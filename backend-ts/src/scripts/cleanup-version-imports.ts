/**
 * Frees space in `version_imports` by nulling import bodies that are no longer
 * needed, then rebuilding the table online so InnoDB returns the space to the
 * filesystem. Safe to rerun.
 *
 * Needs migration `0038_version_import_body_nullable` first. It rebuilds the
 * whole table too, so expect two long rebuilds on a large table; run this at a
 * quiet time.
 *
 * Usage: pnpm cleanup:version-imports [--dry-run]
 */
import { initConfig } from "#src/config.js";
import { versionImports, versions } from "#src/db/schema.js";
import {
  and,
  eq,
  getTableName,
  gt,
  inArray,
  isNotNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { bigint, mysqlSchema, varchar } from "drizzle-orm/mysql-core";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import pino from "pino";
import pretty from "pino-pretty";

// Pretty-printed like dev, whatever SERVER_DEBUG says. The app logger only
// does this after configureLogLevel(), which also turns on file logging.
const logger = pino(
  pretty({
    colorize: process.stdout.isTTY ?? false,
    translateTime: "SYS:yyyy-mm-dd HH:MM:ss.l o",
  })
);

const BATCH_SIZE = 500;
const PAUSE_MS = 100; // breathing room between batches for replication and live traffic
const LOCK_TIMEOUT_S = 5;
const ALTER_RETRIES = 5;
const DRY_RUN = process.argv.includes("--dry-run");

const ER_LOCK_WAIT_TIMEOUT = 1205;
const ER_INNODB_ONLINE_LOG_TOO_BIG = 1799;
const ER_ALTER_OPERATION_NOT_SUPPORTED_REASON = 1846;

// Typed view of information_schema.TABLES. Defined here, outside the schema
// files drizzle-kit reads, so it never shows up in migrations.
const informationSchema = mysqlSchema("information_schema");
const isTables = informationSchema.table("TABLES", {
  tableSchema: varchar("TABLE_SCHEMA", { length: 64 }).notNull(),
  tableName: varchar("TABLE_NAME", { length: 64 }).notNull(),
  dataLength: bigint("DATA_LENGTH", { mode: "number", unsigned: true }),
  dataFree: bigint("DATA_FREE", { mode: "number", unsigned: true }),
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Drizzle wraps driver errors in DrizzleQueryError with the mysql2 error on .cause
function errno(err: unknown): number | undefined {
  const e = err as { errno?: number; cause?: { errno?: number } };
  return e?.cause?.errno ?? e?.errno;
}

async function main() {
  const cfg = initConfig(process.env.RAVEN_CONFIG || undefined);
  // Prefer the migration user: the app's runtime user may lack ALTER
  const databaseUri = cfg.MIGRATION_DATABASE_URI.trim() || cfg.DATABASE_URI;
  if (!databaseUri) {
    throw new Error("Set MIGRATION_DATABASE_URI or DATABASE_URI.");
  }

  // One pinned connection so SET SESSION applies to every statement below
  const conn = await mysql.createConnection(databaseUri);
  const db = drizzle(conn);
  const tableName = getTableName(versionImports);

  try {
    // MySQL 8 caches information_schema table stats for 24h by default
    await db.execute(sql`SET SESSION information_schema_stats_expiry = 0`);

    const [[{ filePerTable }]] = (await db.execute(
      sql`SELECT @@innodb_file_per_table AS filePerTable`
    )) as unknown as [[{ filePerTable: number }]];
    if (!filePerTable) {
      logger.warn(
        `innodb_file_per_table is off, so the rebuild can't shrink any file on disk: ` +
          `freed space stays in the shared tablespace, and the free figures below describe that tablespace.`
      );
    }

    async function tableSize() {
      const [row] = await db
        .select({
          dataLength: isTables.dataLength,
          dataFree: isTables.dataFree,
        })
        .from(isTables)
        .where(
          and(
            eq(isTables.tableSchema, sql<string>`DATABASE()`),
            eq(isTables.tableName, tableName)
          )
        );
      return { dataLength: row?.dataLength ?? 0, dataFree: row?.dataFree ?? 0 };
    }

    const before = await tableSize();
    logger.info(
      `Before: data ${fmt(before.dataLength)}, free ${fmt(before.dataFree)}`
    );

    // ---- 1. Batched backfill: null bodies that are no longer needed ----
    //
    // A body is clearable when it still has content and either
    //   - its version isn't a draft (published or deleted), or
    //   - it isn't its version's current import.
    // Uses currentImportId rather than ULID order: import ids are generated
    // before the insert, so concurrent imports can commit out of id order.
    // A draft with no current import keeps every body (NULL <> id is not true).
    const clearable = and(
      isNotNull(versionImports.body),
      or(
        ne(versions.state, "DRAFT"),
        ne(versionImports.id, versions.currentImportId)
      )
    );

    // Keyset pagination so each row is visited once and the loop always ends,
    // even if some row can't be cleared.
    let lastId = "";
    let cleared = 0;
    while (true) {
      const batch = await db
        .select({ id: versionImports.id })
        .from(versionImports)
        .innerJoin(versions, eq(versions.id, versionImports.versionId))
        .where(and(clearable, gt(versionImports.id, lastId)))
        .orderBy(versionImports.id)
        .limit(BATCH_SIZE);

      if (batch.length === 0) break;

      const ids = batch.map((r) => r.id);
      lastId = ids[ids.length - 1]!;

      if (DRY_RUN) {
        cleared += ids.length;
        continue;
      }

      const [result] = await db
        .update(versionImports)
        .set({ body: null })
        // isNotNull keeps reruns and races harmless
        .where(
          and(inArray(versionImports.id, ids), isNotNull(versionImports.body))
        );

      cleared += result.affectedRows;
      logger.info(`Cleared ${cleared} import bodies so far`);
      await sleep(PAUSE_MS);
    }
    if (DRY_RUN) {
      logger.info(
        `Dry run: would clear ${cleared} import bodies, then rebuild ${tableName}. Nothing was changed.`
      );
      return;
    }
    logger.info(`Backfill done: ${cleared} bodies cleared`);

    // ---- 2. Online rebuild to hand the space back to the filesystem ----
    await db.execute(sql`SET SESSION lock_wait_timeout = ${LOCK_TIMEOUT_S}`);

    for (let attempt = 1; ; attempt++) {
      try {
        await db.execute(
          sql`ALTER TABLE ${versionImports} ENGINE=InnoDB, ALGORITHM=INPLACE, LOCK=NONE`
        );
        break;
      } catch (err) {
        const code = errno(err);
        if (code === ER_LOCK_WAIT_TIMEOUT && attempt < ALTER_RETRIES) {
          logger.warn(
            `Table busy (attempt ${attempt}/${ALTER_RETRIES}), retrying...`
          );
          await sleep(attempt * 5000);
          continue;
        }
        if (code === ER_LOCK_WAIT_TIMEOUT) {
          throw new Error(
            `Could not get a metadata lock on ${tableName} after ${ALTER_RETRIES} attempts. ` +
              `A long-running transaction may be holding it. Rerun later.`,
            { cause: err }
          );
        }
        if (code === ER_INNODB_ONLINE_LOG_TOO_BIG) {
          throw new Error(
            `Writes outpaced the online alter log during the rebuild, so the rebuild was rolled back. ` +
              `The ${cleared} cleared bodies stay cleared, but their space isn't reclaimed yet. ` +
              `Rerun at a quieter time (there will be nothing left to clear, so it goes straight to the rebuild), ` +
              `or raise innodb_online_alter_log_max_size (needs admin rights).`,
            { cause: err }
          );
        }
        if (code === ER_ALTER_OPERATION_NOT_SUPPORTED_REASON) {
          throw new Error(
            `This MySQL setup cannot rebuild ${tableName} online. ` +
              `Put the backend in maintenance mode and rebuild without LOCK=NONE.`,
            { cause: err }
          );
        }
        throw err;
      }
    }

    // ANALYZE reports problems as result rows rather than throwing
    const [analyzeRows] = (await db.execute(
      sql`ANALYZE TABLE ${versionImports}`
    )) as unknown as [{ Msg_type: string; Msg_text: string }[]];
    for (const { Msg_type, Msg_text } of analyzeRows) {
      if (Msg_type === "error" || Msg_type === "warning") {
        logger.warn(
          `ANALYZE TABLE ${Msg_type}: ${Msg_text}. Table stats, and so the sizes below, may be stale.`
        );
      }
    }

    const after = await tableSize();
    logger.info(
      `After: data ${fmt(after.dataLength)}, free ${fmt(after.dataFree)}`
    );
    logger.info(
      `Reclaimed roughly ${fmt(before.dataLength + before.dataFree - after.dataLength - after.dataFree)}`
    );
  } finally {
    await conn.end();
  }
}

function fmt(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  // abs: "Reclaimed" can be negative if the table grew during the run
  let exponent = 0;
  while (
    exponent < units.length - 1 &&
    Math.abs(bytes) >= 1024 ** (exponent + 1)
  ) {
    exponent++;
  }
  return `${(bytes / 1024 ** exponent).toFixed(exponent === 0 ? 0 : 2)} ${units[exponent]}`;
}

main().catch((err) => {
  logger.error(err);
  process.exitCode = 1;
});
