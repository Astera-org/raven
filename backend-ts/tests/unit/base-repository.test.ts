import { type RavenDbClient } from "#src/db/index.js";
import { BaseRepository } from "#v1/db-repositories/base-repository.js";
import { MySqlTransaction } from "drizzle-orm/mysql-core";
import { describe, expect, it, vi } from "vitest";

class TestRepository extends BaseRepository {
  async whichTx() {
    return this.inTransaction(async (tx) => tx);
  }
}

function fakeDb({ insideTransaction = false } = {}) {
  const tx = { name: "tx" };
  const db = Object.assign(
    insideTransaction ? Object.create(MySqlTransaction.prototype) : {},
    { transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(tx)) }
  );
  return { db, tx };
}

function deadlock() {
  return new Error("Failed query", {
    cause: Object.assign(new Error("Deadlock found"), {
      code: "ER_LOCK_DEADLOCK",
    }),
  });
}

function repoOver(db: unknown) {
  return new TestRepository(db as RavenDbClient);
}

describe("BaseRepository#inTransaction", () => {
  it("opens a transaction when the repository isn't in one", async () => {
    const { db, tx } = fakeDb();

    expect(await repoOver(db).whichTx()).toBe(tx);
    expect(db.transaction).toHaveBeenCalledOnce();
  });

  it("joins the repository's transaction instead of opening a savepoint", async () => {
    const { db } = fakeDb({ insideTransaction: true });

    expect(await repoOver(db).whichTx()).toBe(db);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it("retries the transaction after a deadlock", async () => {
    const { db } = fakeDb();
    db.transaction.mockRejectedValueOnce(deadlock());

    await repoOver(db).whichTx();

    expect(db.transaction).toHaveBeenCalledTimes(2);
  });

  it("gives up after three deadlocks", async () => {
    const { db } = fakeDb();
    db.transaction.mockRejectedValue(deadlock());

    await expect(repoOver(db).whichTx()).rejects.toThrow("Failed query");
    expect(db.transaction).toHaveBeenCalledTimes(3);
  });

  it("doesn't retry other errors", async () => {
    const { db } = fakeDb();
    db.transaction.mockRejectedValueOnce(new Error("boom"));

    await expect(repoOver(db).whichTx()).rejects.toThrow("boom");
    expect(db.transaction).toHaveBeenCalledOnce();
  });
});
