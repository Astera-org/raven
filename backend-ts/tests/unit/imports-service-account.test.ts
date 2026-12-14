// How the import routes tell users to give the server access to Google
// files. The routes' other behavior is covered by the integration tests.
import { initConfig } from "#src/config.js";
import { type MediaImportItem } from "#src/db/schema.js";
import { markDriveApiDisabled } from "#src/lib/google/drive-api.js";
import { setServiceAccountTokenProviderForTests } from "#src/lib/google/service-account.js";
import {
  DRIVE_UNAVAILABLE_SHARE_MESSAGE,
  MEDIA_IMPORT_ERROR_MESSAGES,
} from "#src/lib/media/media-import-errors.js";
import { ImporterError } from "@raven/core-import-format";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SERVICE_ACCOUNT_EMAIL,
  useFakeServiceAccount,
} from "./helpers/fake-service-account.js";

const { repos, runGoogleDocImport } = vi.hoisted(() => ({
  repos: {
    versions: { findByImportId: vi.fn() },
    publications: { findById: vi.fn(), canEdit: vi.fn() },
    imports: {
      findMediaImportBatchByImportId: vi.fn(),
      listMediaImportItems: vi.fn(),
    },
  },
  runGoogleDocImport: vi.fn(),
}));

vi.mock("#v1/db-repositories/index.js", () => ({
  makeRepositories: () =>
    new (class {
      versions = repos.versions;
      publications = repos.publications;
      imports = repos.imports;
    })(),
}));
vi.mock("#src/lib/importers/run-google-doc-import.js", () => ({
  runGoogleDocImport,
}));
vi.mock("#v1/routes/publications/helpers/can-create-publication.js", () => ({
  canCreatePublication: vi.fn(async () => true),
}));

const { postImportHandler } = await import("#v1/routes/imports/post-import.js");
const { getImportHandler } = await import("#v1/routes/imports/get-import.js");
const { getImportersHandler } =
  await import("#v1/routes/importers/get-importers.js");

const SHARE = {
  type: "share",
  provider: "google",
  principal: SERVICE_ACCOUNT_EMAIL,
};
const MAKE_PUBLIC = { type: "make-public", provider: "google" };

/** Just enough of a Hono context for the handlers. */
function context(valid: unknown) {
  return {
    var: { user: { id: "u1" } },
    req: {
      valid: () => valid,
      raw: { signal: new AbortController().signal },
    },
    json: (body: unknown, status: number) => ({ body, status }),
  };
}

useFakeServiceAccount();

describe("POST /imports for a private document", () => {
  const PRIVATE_DOC = "The Google document appears to be private.";

  const postPrivateDoc = async () => {
    runGoogleDocImport.mockRejectedValueOnce(
      new ImporterError({ code: "forbidden" }, PRIVATE_DOC)
    );
    const c = context({
      source: {
        type: "url",
        url: "https://docs.google.com/document/d/abc/edit",
      },
      format: { type: "auto" },
      target: { type: "new" },
    });
    return (await postImportHandler(
      c as unknown as Parameters<typeof postImportHandler>[0]
    )) as unknown as { body: Record<string, unknown>; status: number };
  };

  it("suggests sharing it with the service account, or making it public", async () => {
    expect(await postPrivateDoc()).toEqual({
      status: 403,
      body: {
        type: "application_error",
        errors: {
          source: {
            message: expect.stringMatching(
              /Share it with our service account/
            ) as string,
            resolutions: [SHARE, MAKE_PUBLIC],
          },
        },
      },
    });
  });

  it("only suggests making it public without a service account", async () => {
    setServiceAccountTokenProviderForTests(null);

    expect(await postPrivateDoc()).toEqual({
      status: 403,
      body: {
        type: "application_error",
        errors: {
          source: { message: PRIVATE_DOC, resolutions: [MAKE_PUBLIC] },
        },
      },
    });
  });
});

describe("POST /imports for a document Google reports as not found", () => {
  const NOT_FOUND = "Google document not found";

  const postMissingDoc = async () => {
    runGoogleDocImport.mockRejectedValueOnce(
      new ImporterError({ code: "not_found" }, NOT_FOUND)
    );
    const c = context({
      source: {
        type: "url",
        url: "https://docs.google.com/document/d/abc/edit",
      },
      format: { type: "auto" },
      target: { type: "new" },
    });
    return (await postImportHandler(
      c as unknown as Parameters<typeof postImportHandler>[0]
    )) as unknown as { body: Record<string, unknown>; status: number };
  };

  it("says it may not be shared, and how to share it", async () => {
    expect(await postMissingDoc()).toEqual({
      status: 404,
      body: {
        type: "application_error",
        errors: {
          source: {
            message: expect.stringMatching(
              /isn't shared with our service account/
            ) as string,
            resolutions: [SHARE, MAKE_PUBLIC],
          },
        },
      },
    });
  });

  it("keeps the importer's message without a service account", async () => {
    setServiceAccountTokenProviderForTests(null);

    expect(await postMissingDoc()).toEqual({
      status: 404,
      body: {
        type: "application_error",
        errors: { source: { message: NOT_FOUND } },
      },
    });
  });
});

describe("GET /imports/:id", () => {
  const driveItem: Omit<MediaImportItem, "data"> = {
    id: "i1",
    batchId: "b1",
    ref: "raven-media://fig-1",
    media: {
      ref: "raven-media://fig-1",
      figureType: "image",
      source: {
        type: "url",
        url: "https://drive.google.com/file/d/abc/view",
      },
    },
    status: "failed",
    s3Url: null,
    error: "Google Drive file ... is not accessible",
    errorCode: "unavailable",
  };

  beforeEach(() => {
    repos.versions.findByImportId.mockResolvedValue({
      id: "v1",
      publicationId: "p1",
    });
    repos.publications.findById.mockResolvedValue({ id: "p1", ownerId: "u1" });
    repos.publications.canEdit.mockResolvedValue(true);
    repos.imports.findMediaImportBatchByImportId.mockResolvedValue({
      id: "b1",
      status: "failed",
    });
    repos.imports.listMediaImportItems.mockResolvedValue([driveItem]);
  });

  const getImport = async () => {
    const c = context({ id: "01JDZ0000000000000000IMPRT" });
    const { body } = (await getImportHandler(
      c as unknown as Parameters<typeof getImportHandler>[0]
    )) as unknown as {
      body: Record<string, unknown> & {
        uploads: { error: Record<string, unknown> | null }[];
      };
    };
    expect(body).not.toHaveProperty("serviceAccountEmail");
    return body.uploads[0]!.error;
  };

  it("suggests sharing unavailable Drive media with the service account", async () => {
    expect(await getImport()).toEqual({
      code: "unavailable",
      message: DRIVE_UNAVAILABLE_SHARE_MESSAGE,
      resolutions: [SHARE, MAKE_PUBLIC],
    });
  });

  it("only suggests making it public without a service account", async () => {
    setServiceAccountTokenProviderForTests(null);

    expect(await getImport()).toEqual({
      code: "unavailable",
      message: MEDIA_IMPORT_ERROR_MESSAGES.unavailable,
      resolutions: [MAKE_PUBLIC],
    });
  });

  it("only suggests making it public when the Drive API is disabled", async () => {
    markDriveApiDisabled();

    expect(await getImport()).toEqual({
      code: "unavailable",
      message: MEDIA_IMPORT_ERROR_MESSAGES.unavailable,
      resolutions: [MAKE_PUBLIC],
    });
  });
});

describe("GET /importers", () => {
  beforeAll(() => {
    initConfig("tests/raven.test.toml");
  });

  const getImporters = async () => {
    const { body } = (await getImportersHandler(
      context(undefined) as unknown as Parameters<typeof getImportersHandler>[0]
    )) as unknown as {
      body: {
        providers: { id: string; access: unknown[] }[];
        formats: unknown[];
        media: { mediaTypes: string[]; extensions: string[] };
      };
    };
    return body;
  };

  it("lists the Google provider's access options and the Google Docs format", async () => {
    const body = await getImporters();

    expect(body.providers).toEqual([
      {
        id: "google",
        hosts: ["docs.google.com", "drive.google.com"],
        access: [SHARE, MAKE_PUBLIC],
      },
    ]);
    expect(body.formats).toEqual([
      {
        type: "gdoc",
        accepts: [
          {
            source: "url",
            urlPatterns: ["https://docs.google.com/document/d/:id{/*}?"],
          },
        ],
      },
    ]);
    expect(body.media.extensions).toContain(".png");
    expect(body.media.mediaTypes).toContain("image/png");
    expect(body.media.mediaTypes).toContain("image/jpeg");
  });

  it("doesn't offer sharing without a service account", async () => {
    setServiceAccountTokenProviderForTests(null);

    expect((await getImporters()).providers[0]!.access).toEqual([MAKE_PUBLIC]);
  });
});
