import {
  getDb,
  type RavenDb,
  type RavenDbClient,
  type RavenDbTx,
} from "#src/db/index.js";
import { TransactionRollbackError } from "drizzle-orm";
import { type BaseRepository } from "./base-repository.js";
import { ContributorsRepository } from "./contributors-repository.js";
import { ImportRepository } from "./import-repository.js";
import { NotificationsRepository } from "./notifications-repository.js";
import { OrgsRepository } from "./orgs-repository.js";
import { PublicationsRepository } from "./publications-repository.js";
import { SessionsRepository } from "./sessions-repository.js";
import { SidecarsRepository } from "./sidecars-repository.js";
import { UsersRepository } from "./users-repository.js";
import { VersionsRepository } from "./versions-repository.js";

abstract class RepositoriesBase<Db extends RavenDbClient> {
  #cache = new Map<string, BaseRepository>();
  constructor(protected readonly db: Db) {}

  /** Runs fn atomically. If already inside a transaction, joins it instead of nesting. */
  abstract transaction<T>(
    fn: (repos: TxRepositories, tx: RavenDbTx) => Promise<T>
  ): Promise<T>;

  /** Escape hatch for when the transaction was opened elsewhere. */
  withTx(tx: RavenDbTx): TxRepositories {
    return new TxRepositories(tx);
  }

  #memo<T extends BaseRepository>(key: string, make: () => T): T {
    if (!this.#cache.has(key)) this.#cache.set(key, make());
    return this.#cache.get(key) as T;
  }

  // --------------------------- Repositories getters ---------------------------
  // All repositories should be added here with memoization for consistent access
  // ----------------------------------------------------------------------------

  get contributors() {
    return this.#memo(
      "contributors",
      () => new ContributorsRepository(this.db)
    );
  }

  get imports() {
    return this.#memo("imports", () => new ImportRepository(this.db));
  }

  get notifications() {
    return this.#memo(
      "notifications",
      () => new NotificationsRepository(this.db)
    );
  }

  get orgs() {
    return this.#memo("orgs", () => new OrgsRepository(this.db));
  }

  get publications() {
    return this.#memo(
      "publications",
      () => new PublicationsRepository<Db>(this.db)
    );
  }

  get sessions() {
    return this.#memo("sessions", () => new SessionsRepository(this.db));
  }

  get sidecars() {
    return this.#memo("sidecars", () => new SidecarsRepository(this.db));
  }

  get users() {
    return this.#memo("users", () => new UsersRepository(this.db));
  }

  get versions() {
    return this.#memo("versions", () => new VersionsRepository<Db>(this.db));
  }
}

class DbRepositories extends RepositoriesBase<RavenDb> {
  constructor(db: RavenDb = getDb()) {
    super(db);
  }

  override async transaction<T>(
    fn: (repos: TxRepositories, tx: RavenDbTx) => Promise<T>
  ): Promise<T> {
    return this.db.transaction((tx) => fn(new TxRepositories(tx), tx));
  }
}

class TxRepositories extends RepositoriesBase<RavenDbTx> {
  override db: RavenDbTx;
  constructor(db: RavenDbTx) {
    super(db);
    this.db = db;
  }

  /** Joins the transaction instead of nesting. */
  override async transaction<T>(
    fn: (repos: TxRepositories, tx: RavenDbTx) => Promise<T>
  ): Promise<T> {
    return fn(this, this.db);
  }

  /** Escape hatch for when the transaction was opened elsewhere. */
  override withTx(tx: RavenDbTx): TxRepositories {
    return new TxRepositories(tx);
  }

  /**
   * This is the entire logic of rollback, drizzle just throws an exception and
   * if the `transaction` callback function ends in a thrown exception then it
   * will rollback.
   *
   * If it returns regularly then it will commit the changes.
   *
   * If you catch this error before you leave the transaction callback then it
   * _**will not work**_.
   */
  rollback(): never {
    throw new TransactionRollbackError();
  }
}

export const makeRepositories = (db: RavenDb = getDb()) =>
  new DbRepositories(db);
export type Repositories = DbRepositories | TxRepositories;

// Do not ever call `new XxRepositories()` outside this file, but feel free
// to use their types.
export { type DbRepositories, type TxRepositories };
