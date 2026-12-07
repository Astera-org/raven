// The Drive paths through the media helpers when a service account is
// configured. media.test.ts covers the public-URL paths used without one.
import { initConfig } from "#src/config.js";
import { MediaUnavailableError } from "#src/lib/errors/media-errors.js";
import { canUseDriveApi, DriveAccess } from "#src/lib/google/drive-api.js";
import { _downloadMedia } from "#src/lib/media/download-media.js";
import { _fetchVersionId } from "#src/lib/media/fetch-version-id.js";
import {
  _getGoogleDriveFilename,
  DriveAccessError,
} from "#src/lib/media/get-google-drive-filename.js";
import { permanentMediaImportFailure } from "#src/lib/media/media-import-errors.js";
import { createHash } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  driveErrorResponse,
  SERVICE_ACCOUNT_TOKEN,
  useFakeServiceAccount,
} from "./helpers/fake-service-account.js";

const FILE_ID = "abc123";
const DRIVE_URL = `https://drive.google.com/file/d/${FILE_ID}/view`;
const API_FILE = `https://www.googleapis.com/drive/v3/files/${FILE_ID}`;
const PUBLIC_DOWNLOAD = `https://drive.google.com/uc?export=download&id=${FILE_ID}`;
const BYTES = Buffer.from("png-bytes");

type Route = (request: Request) => Response;

/**
 * The Drive endpoints the media helpers call. Each answers successfully by
 * default; tests override the ones they're about.
 */
function driveRoutes(overrides: Partial<Record<DriveEndpoint, Route>> = {}) {
  const routes: Record<DriveEndpoint, Route> = {
    apiName: () => Response.json({ name: "photo.png" }),
    apiModifiedTime: () =>
      Response.json({ modifiedTime: "2026-12-01T10:00:00.000Z" }),
    apiMedia: () =>
      new Response(BYTES, { headers: { "Content-Type": "image/png" } }),
    publicPage: () =>
      new Response(
        "<html><head><title>photo.png - Google Drive</title></head></html>",
        { headers: { "Content-Type": "text/html" } }
      ),
    publicDownload: () =>
      new Response(BYTES, {
        headers: {
          "Content-Type": "image/png",
          "Last-Modified": "Mon, 30 Nov 2026 10:00:00 GMT",
        },
      }),
    ...overrides,
  };
  return routes;
}

type DriveEndpoint =
  "apiName" | "apiModifiedTime" | "apiMedia" | "publicPage" | "publicDownload";

function endpointOf(url: URL): DriveEndpoint {
  if (url.href.startsWith(API_FILE)) {
    if (url.searchParams.get("alt") === "media") return "apiMedia";
    return url.searchParams.get("fields") === "name"
      ? "apiName"
      : "apiModifiedTime";
  }
  if (url.href === PUBLIC_DOWNLOAD) return "publicDownload";
  if (url.href === DRIVE_URL) return "publicPage";
  throw new Error(`Unexpected request to ${url.href}`);
}

/** Stubs fetch with `routes`, and returns the requests it receives. */
function stubDrive(routes: Record<DriveEndpoint, Route>) {
  const requests: { endpoint: DriveEndpoint; request: Request }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const endpoint = endpointOf(new URL(request.url));
      requests.push({ endpoint, request });
      return routes[endpoint](request);
    })
  );
  return {
    endpoints: () => requests.map(({ endpoint }) => endpoint),
    authorization: (endpoint: DriveEndpoint) =>
      requests
        .find((r) => r.endpoint === endpoint)
        ?.request.headers.get("Authorization"),
  };
}

function versionHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

beforeAll(() => {
  initConfig("tests/raven.test.toml");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const serviceAccount = useFakeServiceAccount();

describe("_downloadMedia with a service account", () => {
  it("downloads through the Drive API with the token", async () => {
    const drive = stubDrive(driveRoutes());

    const { buffer, extension } = await _downloadMedia(DRIVE_URL);

    expect(buffer.equals(BYTES)).toBe(true);
    expect(extension).toBe(".png");
    expect(drive.endpoints()).toEqual(["apiName", "apiMedia"]);
    expect(drive.authorization("apiMedia")).toBe(
      `Bearer ${SERVICE_ACCOUNT_TOKEN}`
    );
  });

  it("uses the public URLs when no token can be obtained", async () => {
    serviceAccount.tokenOk = false;
    const drive = stubDrive(driveRoutes());

    const { buffer } = await _downloadMedia(DRIVE_URL);

    expect(buffer.equals(BYTES)).toBe(true);
    expect(drive.endpoints()).toEqual(["publicPage", "publicDownload"]);
  });

  it("reports a file that isn't shared with the service account", async () => {
    stubDrive(driveRoutes({ apiMedia: () => driveErrorResponse(404) }));

    const download = _downloadMedia(DRIVE_URL);

    await expect(download).rejects.toThrow(DriveAccessError);
    await expect(download).rejects.toThrow(/Share it with the service account/);
  });

  it.each([
    [["accessNotConfigured"], []],
    [[], ["SERVICE_DISABLED"]],
  ])(
    "falls back to the public URLs when the API is disabled (%j %j)",
    async (reasons, details) => {
      const disabled = () => driveErrorResponse(403, reasons, details);
      const drive = stubDrive(
        driveRoutes({
          apiName: disabled,
          apiMedia: disabled,
          apiModifiedTime: disabled,
        })
      );

      const { buffer } = await _downloadMedia(DRIVE_URL);

      expect(buffer.equals(BYTES)).toBe(true);
      // The name lookup finds the API disabled, so the download doesn't
      // try it again.
      expect(drive.endpoints()).toEqual([
        "apiName",
        "publicPage",
        "publicDownload",
      ]);
      expect(await canUseDriveApi()).toBe(false);
    }
  );

  it("downloads from the public URL when the download finds the API disabled", async () => {
    const drive = stubDrive(
      driveRoutes({
        apiMedia: () => driveErrorResponse(403, ["accessNotConfigured"]),
      })
    );

    const { buffer } = await _downloadMedia(DRIVE_URL);

    expect(buffer.equals(BYTES)).toBe(true);
    expect(drive.endpoints()).toEqual([
      "apiName",
      "apiMedia",
      "publicPage",
      "publicDownload",
    ]);
  });

  it.each([
    [
      "a rate-limit 403",
      () => driveErrorResponse(403, ["userRateLimitExceeded"]),
    ],
    ["a 429", () => driveErrorResponse(429)],
    ["a 5xx", () => new Response(null, { status: 503 })],
  ])("leaves %s to be retried", async (_, apiMedia) => {
    stubDrive(driveRoutes({ apiMedia }));

    const error = await _downloadMedia(DRIVE_URL).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(permanentMediaImportFailure(error)).toBeNull();
  });

  it.each([
    [
      "cannotDownloadFile",
      /turned off downloading for viewers/,
      "download-blocked",
    ],
    [
      "fileNotDownloadable",
      /Google Docs, Sheets or Slides file/,
      "download-blocked",
    ],
    [
      "downloadQuotaExceeded",
      /downloaded too often/,
      "download-quota-exceeded",
    ],
  ])(
    "fails %s permanently with its own code",
    async (reason, message, code) => {
      stubDrive(
        driveRoutes({ apiMedia: () => driveErrorResponse(403, [reason]) })
      );

      const error = await _downloadMedia(DRIVE_URL).catch((e: unknown) => e);

      expect(error).not.toBeInstanceOf(MediaUnavailableError);
      expect((error as Error).message).toMatch(message);
      expect(permanentMediaImportFailure(error)?.code).toBe(code);
    }
  );
});

describe("_getGoogleDriveFilename with a service account", () => {
  it("reads the name from the Drive API with the token", async () => {
    const drive = stubDrive(driveRoutes());

    expect(await _getGoogleDriveFilename(FILE_ID)).toBe("photo.png");
    expect(drive.authorization("apiName")).toBe(
      `Bearer ${SERVICE_ACCOUNT_TOKEN}`
    );
  });

  it("reports a file that isn't shared, naming it by URL", async () => {
    stubDrive(driveRoutes({ apiName: () => driveErrorResponse(404) }));

    const lookup = _getGoogleDriveFilename(FILE_ID);

    await expect(lookup).rejects.toThrow(DriveAccessError);
    await expect(lookup).rejects.toThrow(DRIVE_URL);
  });

  it("reads the public page when the API is disabled", async () => {
    const drive = stubDrive(
      driveRoutes({
        apiName: () => driveErrorResponse(403, ["accessNotConfigured"]),
      })
    );

    expect(await _getGoogleDriveFilename(FILE_ID)).toBe("photo.png");
    expect(drive.endpoints()).toEqual(["apiName", "publicPage"]);
  });

  it.each([
    ["a 5xx", () => new Response(null, { status: 503 })],
    ["a name without an extension", () => Response.json({ name: "photo" })],
  ])("returns null for %s", async (_, apiName) => {
    stubDrive(driveRoutes({ apiName }));

    expect(await _getGoogleDriveFilename(FILE_ID)).toBeNull();
  });
});

describe("_fetchVersionId with a service account", () => {
  it("hashes the Drive API's modifiedTime", async () => {
    stubDrive(driveRoutes());

    expect(await _fetchVersionId(DRIVE_URL)).toBe(
      versionHash("2026-12-01T10:00:00.000Z")
    );
  });

  it("uses the public URL's Last-Modified when the API is disabled", async () => {
    stubDrive(
      driveRoutes({
        apiModifiedTime: () => driveErrorResponse(403, ["accessNotConfigured"]),
      })
    );

    expect(await _fetchVersionId(DRIVE_URL)).toBe(
      versionHash("Mon, 30 Nov 2026 10:00:00 GMT")
    );
    expect(await canUseDriveApi()).toBe(false);
  });

  it("returns null when the Drive API request fails", async () => {
    stubDrive(driveRoutes({ apiModifiedTime: () => driveErrorResponse(404) }));

    expect(await _fetchVersionId(DRIVE_URL)).toBeNull();
  });
});

describe("a DriveAccess shared by a file's steps", () => {
  it("keeps the decision made when it was created", async () => {
    serviceAccount.tokenOk = false;
    const driveAccess = await DriveAccess.choose();
    serviceAccount.tokenOk = true;
    const drive = stubDrive(driveRoutes());

    await _fetchVersionId(DRIVE_URL, driveAccess);
    await _downloadMedia(DRIVE_URL, { driveAccess });

    expect(drive.endpoints()).toEqual([
      "publicDownload",
      "publicPage",
      "publicDownload",
    ]);
  });

  it("switches later steps to the public URLs once one finds the API disabled", async () => {
    const driveAccess = await DriveAccess.choose();
    const disabled = () => driveErrorResponse(403, ["accessNotConfigured"]);
    const drive = stubDrive(
      driveRoutes({
        apiName: disabled,
        apiMedia: disabled,
        apiModifiedTime: disabled,
      })
    );

    await _fetchVersionId(DRIVE_URL, driveAccess);
    const { buffer } = await _downloadMedia(DRIVE_URL, { driveAccess });

    expect(buffer.equals(BYTES)).toBe(true);
    expect(driveAccess.viaApi).toBe(false);
    // Only the version id's request reaches the API.
    expect(drive.endpoints()).toEqual([
      "apiModifiedTime",
      "publicDownload",
      "publicPage",
      "publicDownload",
    ]);
  });
});
