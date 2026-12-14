import { type RavenDbClient, type RavenDbTx } from "#src/db/index.js";
import { isDeadlockError } from "#src/lib/utils/db-errors.js";
import { MySqlTransaction } from "drizzle-orm/mysql-core";
import { setTimeout } from "node:timers/promises";

const MAX_DEADLOCK_ATTEMPTS = 3;
const DEADLOCK_RETRY_BASE_MS = 20;

export class BaseRepository<Db extends RavenDbClient = RavenDbClient> {
  constructor(protected db: Db) {}

  /**
   * Runs fn in a new transaction, or in the one this repository is already
   * bound to. Use it instead of `this.db.transaction`, which would open a
   * savepoint there.
   *
   * When it opened the transaction itself, it retries fn on a deadlock, so
   * fn must only touch `tx`: anything else would run again.
   */
  protected async inTransaction<R>(
    fn: (tx: RavenDbTx) => Promise<R>
  ): Promise<R> {
    // Join rather than open a savepoint: Drizzle names savepoints by depth,
    // so concurrent calls in one transaction would share (and release) the
    // same one. A deadlock rolls back the caller's whole transaction too,
    // so only the caller can retry it.
    if (this.db instanceof MySqlTransaction) return fn(this.db);

    for (let attempt = 1; ; attempt++) {
      try {
        return await this.db.transaction(fn);
      } catch (e) {
        if (attempt >= MAX_DEADLOCK_ATTEMPTS || !isDeadlockError(e)) throw e;
        // Jitter so the transactions that deadlocked don't collide again.
        await setTimeout(
          DEADLOCK_RETRY_BASE_MS * attempt * (1 + Math.random())
        );
      }
    }
  }
}
