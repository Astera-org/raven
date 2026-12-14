import { type Repositories } from "#v1/db-repositories/index.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { calls, deleteDraftDois, logger, tx } = vi.hoisted(() => {
  const calls: string[] = [];
  const track = <T>(name: string, impl: () => T) =>
    vi.fn((..._args: unknown[]) => {
      calls.push(name);
      return impl();
    });
  return {
    calls,
    logger: { error: vi.fn() },
    deleteDraftDois: vi.fn(),
    tx: {
      publications: {
        findForUpdate: track("lockPublication", () => undefined as unknown),
        delete: track("deletePublication", () => undefined),
      },
      versions: {
        findDraftIdByPubId: vi.fn(),
        findForUpdate: track("lockDraft", () => undefined as unknown),
        hasPublished: vi.fn(),
        listDois: vi.fn(),
        listIdsByPublication: vi.fn(),
        listLinkedMediaAssetIdsForUpdate: track("lockAssets", () => ["a1"]),
        deleteDraft: track("deleteDraft", () => 1),
        softDeleteUnlinkedMediaAssets: track("softDeleteAssets", () => 0),
      },
    },
  };
});

vi.mock("#src/lib/datacite/client.js", () => ({ deleteDraftDois }));
vi.mock("#src/lib/logger.js", () => ({ logger }));
vi.mock("#src/lib/publication-doi-lock.js", () => ({
  withPublicationDoiLock: (_id: string, fn: () => Promise<unknown>) => fn(),
}));

const { deleteDraft } =
  await import("#v1/routes/publications/helpers/delete-draft.js");
const { deleteUnpublishedPublication } =
  await import("#v1/routes/publications/helpers/delete-unpublished-publication.js");

const repos = {
  transaction: async <T>(fn: (t: typeof tx) => Promise<T>) => {
    const result = await fn(tx);
    calls.push("commit");
    return result;
  },
} as unknown as Repositories;
const run = () => deleteDraft({ repos, publicationId: "p1" });

const PUBLICATION = { id: "p1", doi: "10.1/pub" };
const DRAFT = { id: "v2", state: "DRAFT", doi: "10.1/v2" };

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  deleteDraftDois.mockImplementation(async (dois: string[]) => {
    calls.push(`datacite:${dois.join(",")}`);
    return true;
  });
  tx.publications.findForUpdate.mockImplementation(() => {
    calls.push("lockPublication");
    return PUBLICATION;
  });
  tx.versions.findDraftIdByPubId.mockResolvedValue(DRAFT.id);
  tx.versions.findForUpdate.mockImplementation(() => {
    calls.push("lockDraft");
    return DRAFT;
  });
  tx.versions.hasPublished.mockResolvedValue(true);
  tx.versions.listDois.mockResolvedValue(["10.1/v1-draft"]);
  tx.versions.listIdsByPublication.mockResolvedValue(["v1"]);
});

describe("deleteDraft", () => {
  it("deletes only the draft of a published publication, then its DOI", async () => {
    expect(await run()).toBe(true);

    expect(calls).toEqual([
      "lockPublication",
      "lockDraft",
      "lockAssets",
      "deleteDraft",
      "softDeleteAssets",
      "commit",
      "datacite:10.1/v2",
    ]);
    expect(tx.versions.listLinkedMediaAssetIdsForUpdate).toHaveBeenCalledWith([
      "v2",
    ]);
    expect(tx.versions.softDeleteUnlinkedMediaAssets).toHaveBeenCalledWith([
      "a1",
    ]);
    expect(tx.publications.delete).not.toHaveBeenCalled();
  });

  it("deletes the whole publication if it was never published", async () => {
    tx.versions.hasPublished.mockResolvedValue(false);

    expect(await run()).toBe(true);

    expect(calls).toEqual([
      "lockPublication",
      "lockDraft",
      "lockAssets",
      "deletePublication",
      "softDeleteAssets",
      "commit",
      "datacite:10.1/pub",
      "datacite:10.1/v1-draft",
    ]);
    expect(tx.versions.listLinkedMediaAssetIdsForUpdate).toHaveBeenCalledWith([
      "v1",
    ]);
    expect(tx.versions.deleteDraft).not.toHaveBeenCalled();
  });

  it("deletes nothing if a publish finished while it waited", async () => {
    tx.versions.findForUpdate.mockResolvedValue({
      ...DRAFT,
      state: "PUBLISHED",
    });

    expect(await run()).toBe(false);

    expect(tx.versions.deleteDraft).not.toHaveBeenCalled();
    expect(tx.publications.delete).not.toHaveBeenCalled();
    expect(deleteDraftDois).not.toHaveBeenCalled();
  });

  it("returns false when there's no draft", async () => {
    tx.versions.findDraftIdByPubId.mockResolvedValue(null);

    expect(await run()).toBe(false);
    expect(deleteDraftDois).not.toHaveBeenCalled();
  });

  it("still succeeds when DataCite fails, trying every DOI and logging the failures", async () => {
    tx.versions.hasPublished.mockResolvedValue(false);
    deleteDraftDois.mockImplementation(
      async (dois: string[]) => dois[0] !== "10.1/pub"
    );

    expect(await run()).toBe(true);

    expect(deleteDraftDois.mock.calls).toEqual([
      [["10.1/pub"]],
      [["10.1/v1-draft"]],
    ]);
    expect(logger.error).toHaveBeenCalledWith(
      { publicationId: "p1", dois: ["10.1/pub"] },
      expect.any(String)
    );
  });
});

describe("deleteUnpublishedPublication", () => {
  const remove = () =>
    deleteUnpublishedPublication({ repos, publicationId: "p1" });

  it("changes nothing for a publication with a published version", async () => {
    expect(await remove()).toBe("published");
    expect(tx.publications.delete).not.toHaveBeenCalled();
    expect(deleteDraftDois).not.toHaveBeenCalled();
  });

  it("deletes a never-published publication, then its DOIs", async () => {
    tx.versions.hasPublished.mockResolvedValue(false);

    expect(await remove()).toBe("deleted");
    expect(calls).toEqual([
      "lockPublication",
      "lockAssets",
      "deletePublication",
      "softDeleteAssets",
      "commit",
      "datacite:10.1/pub",
      "datacite:10.1/v1-draft",
    ]);
  });

  it("reports a publication that's already gone", async () => {
    tx.publications.findForUpdate.mockResolvedValue(undefined);
    expect(await remove()).toBe("not-found");
  });
});
