import { type postDoiRoute } from "#v1/routes/publications/post-doi.js";
import { type HandlerContext } from "#v1/types/handler.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  datacite: {
    mintDoiForNewVersionDraft: vi.fn(),
    mintDoisForNewPubDraft: vi.fn(),
    updateDraftDois: vi.fn(),
  },
  repos: {
    publications: { findById: vi.fn(), canEdit: vi.fn(), update: vi.fn() },
    versions: {
      findDraftForPublication: vi.fn(),
      findById: vi.fn(),
      update: vi.fn(),
    },
    orgs: { listPotentialOrgsForPublication: vi.fn() },
  },
}));

vi.mock("#src/lib/datacite/client.js", () => mocks.datacite);
vi.mock("#src/lib/publication-doi-lock.js", () => ({
  DoiLockTimeoutError: class extends Error {},
  withPublicationDoiLock: (_id: string, fn: () => Promise<unknown>) => fn(),
}));
vi.mock("#v1/db-repositories/index.js", () => ({
  makeRepositories: () => mocks.repos,
}));

const { postDoiHandler } = await import("#v1/routes/publications/post-doi.js");

const PUBLICATION = { id: "p1", ownerId: "u1", state: "DRAFT", doi: null };
const DRAFT = { id: "v1", state: "DRAFT", doi: null, versionNumber: 1 };

const context = {
  json: (body: unknown, status: number) => Response.json(body, { status }),
  req: { valid: () => ({ id: PUBLICATION.id }) },
  var: { user: { id: "u1" }, logger: { error: vi.fn() } },
} as unknown as HandlerContext<typeof postDoiRoute>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.repos.publications.findById.mockResolvedValue(PUBLICATION);
  mocks.repos.publications.canEdit.mockResolvedValue(true);
  mocks.repos.versions.findDraftForPublication.mockResolvedValue(DRAFT);
  mocks.repos.orgs.listPotentialOrgsForPublication.mockResolvedValue([
    { doiMintingEnabled: true },
  ]);
});

describe("POST /publications/id/{id}/doi", () => {
  it("mints nothing for a draft deleted while it waited for the DOI lock", async () => {
    mocks.repos.versions.findById.mockResolvedValue(undefined);

    const resp = (await postDoiHandler(context)) as Response;

    expect(resp.status).toBe(409);
    expect(await resp.json()).toEqual({
      type: "application_error",
      errors: { draft: { message: "No open draft found for publication" } },
    });
    expect(mocks.datacite.mintDoisForNewPubDraft).not.toHaveBeenCalled();
    expect(mocks.datacite.mintDoiForNewVersionDraft).not.toHaveBeenCalled();
    expect(mocks.datacite.updateDraftDois).not.toHaveBeenCalled();
    expect(mocks.repos.versions.update).not.toHaveBeenCalled();
  });

  it("mints nothing for a draft published while it waited for the DOI lock", async () => {
    mocks.repos.versions.findById.mockResolvedValue({
      ...DRAFT,
      state: "PUBLISHED",
    });

    const resp = (await postDoiHandler(context)) as Response;

    expect(resp.status).toBe(409);
    expect(mocks.datacite.mintDoisForNewPubDraft).not.toHaveBeenCalled();
  });
});
