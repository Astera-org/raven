import {
  type makeRepositories,
  type TxRepositories,
} from "#v1/db-repositories/index.js";
import { describe, expect, it } from "vitest";

// Outside a transaction a row lock is released as soon as its statement
// finishes, so these methods only type-check on transaction repositories.
describe("lock methods", () => {
  it("only type-check inside a transaction", () => {
    const neverCalled = (
      repos: ReturnType<typeof makeRepositories>,
      tx: TxRepositories
    ) => {
      // @ts-expect-error - requires a transaction
      void repos.versions.findForUpdate("id");
      // @ts-expect-error - requires a transaction
      void repos.versions.findBodyForUpdate("id");
      // @ts-expect-error - requires a transaction
      void repos.publications.findForUpdate("id");
      // @ts-expect-error - requires a transaction
      void repos.versions.listLinkedMediaAssetIdsForUpdate(["id"]);
      // @ts-expect-error - requires a transaction
      void repos.versions.softDeleteUnlinkedMediaAssets(["id"]);

      void tx.versions.findForUpdate("id");
      void tx.versions.findBodyForUpdate("id");
      void tx.publications.findForUpdate("id");
      void tx.versions.listLinkedMediaAssetIdsForUpdate(["id"]);
      void tx.versions.softDeleteUnlinkedMediaAssets(["id"]);
    };
    expect(neverCalled).toBeTypeOf("function");
  });
});
