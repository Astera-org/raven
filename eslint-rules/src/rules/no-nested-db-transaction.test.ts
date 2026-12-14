import { describe, expect, it } from "vitest";

import { lintWithTypes } from "./lint-with-types.js";

function lint(code: string) {
  return lintWithTypes("no-nested-db-transaction", code);
}

describe("no-nested-db-transaction", () => {
  it("flags .transaction() on a transaction", () => {
    const code = [
      "export async function handler() {",
      "  await getDb().transaction(async (tx) => tx.transaction(async () => 1));",
      "}",
      "",
    ].join("\n");

    const messages = lint(code);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.messageId).toBe("nestedDbTransaction");
    expect(messages[0]?.message).toContain("'tx'");
  });

  it("flags .transaction() on a client typed as either kind", () => {
    const code = [
      "export async function handler(db: RavenDbClient) {",
      "  await db.transaction(async () => 1);",
      "}",
      "",
    ].join("\n");

    expect(lint(code)).toHaveLength(1);
  });

  it("flags .transaction() on a db typed by a type parameter that allows a transaction", () => {
    const code = [
      "export class VersionsRepository<Db extends RavenDbClient = RavenDbClient> {",
      "  constructor(private db: Db) {}",
      "  async run() {",
      "    return this.db.transaction(async () => 1);",
      "  }",
      "}",
      "",
    ].join("\n");

    const messages = lint(code);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toContain("'this.db'");
  });

  it("allows .transaction() on a client that is never a transaction", () => {
    const code = [
      "export async function handler(db: RavenDb) {",
      "  await getDb().transaction(async () => 1);",
      "  await db.transaction(async () => 1);",
      "}",
      "",
    ].join("\n");

    expect(lint(code)).toHaveLength(0);
  });

  it("allows Repositories.transaction, which joins an open transaction", () => {
    const code = [
      "export async function handler(repos: Repositories, txRepos: TxRepositories) {",
      "  await repos.transaction(async () => 1);",
      "  await txRepos.transaction(async () => 1);",
      "}",
      "",
    ].join("\n");

    expect(lint(code)).toHaveLength(0);
  });
});
