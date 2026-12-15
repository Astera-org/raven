import {
  classifyDriveApiFailure,
  DriveAccess,
  driveApiFileUrl,
} from "#src/lib/google/drive-api.js";
import { createGoogleAuthFetch } from "#src/lib/google/google-auth-fetch.js";
import { getServiceAccountTokenProvider } from "#src/lib/google/service-account.js";
import { logger, urlForLog } from "#src/lib/logger.js";
import { createHash } from "node:crypto";
import { _applyDevMediaOriginOverride } from "./apply-dev-media-origin-override.js";
import { _extractGoogleDriveId } from "./extract-google-drive-id.js";

/**
 * Return a version identifier for the remote file: the `Last-Modified` header
 * of a HEAD request, or the Drive API's `modifiedTime` for Drive files read
 * through the API. Hashed to a short string safe for use in S3 keys. Returns
 * null for base64 data URIs or when no modification time is available.
 *
 * @param driveAccess - Shared with the file's other steps; chosen here if omitted
 */
export async function _fetchVersionId(
  url: string,
  driveAccess?: DriveAccess
): Promise<string | null> {
  if (url.startsWith("data:")) return null;

  const driveId = _extractGoogleDriveId(url);
  if (driveId) driveAccess ??= await DriveAccess.choose();
  const rawValue =
    driveId && driveAccess?.viaApi
      ? await fetchDriveModifiedTime(driveId, url, driveAccess)
      : await fetchLastModified(
          driveId ? publicDriveDownloadUrl(driveId) : url,
          url
        );
  if (!rawValue) return null;

  return createHash("sha256").update(rawValue).digest("hex").slice(0, 12);
}

function publicDriveDownloadUrl(driveId: string): string {
  return `https://drive.google.com/uc?export=download&id=${driveId}`;
}

async function fetchLastModified(
  downloadUrl: string,
  url: string
): Promise<string | null> {
  let response: Response;
  try {
    const serviceAccount = getServiceAccountTokenProvider();
    const googleAuthFetch = createGoogleAuthFetch({ serviceAccount });
    response = await googleAuthFetch(
      _applyDevMediaOriginOverride(downloadUrl),
      {
        method: "HEAD",
        redirect: "follow",
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (e) {
    logger.warn({ url: urlForLog(url), err: e }, `HEAD request failed`);
    return null;
  }

  const lastModified = response.headers.get("Last-Modified");
  if (!lastModified) {
    logger.warn({ url: urlForLog(url) }, `No Last-Modified in HEAD response`);
  }
  return lastModified;
}

async function fetchDriveModifiedTime(
  driveId: string,
  url: string,
  driveAccess: DriveAccess
): Promise<string | null> {
  try {
    const serviceAccount = getServiceAccountTokenProvider();
    const googleAuthFetch = createGoogleAuthFetch({ serviceAccount });
    const response = await googleAuthFetch(
      driveApiFileUrl(driveId, { fields: "modifiedTime" }),
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!response.ok) {
      if ((await classifyDriveApiFailure(response)) === "api-disabled") {
        driveAccess.fallBackToPublicUrls();
        return await fetchLastModified(publicDriveDownloadUrl(driveId), url);
      }
      throw new Error(`HTTP ${response.status}`);
    }

    const body: unknown = await response.json();
    const modifiedTime =
      typeof body === "object" && body !== null && "modifiedTime" in body
        ? body.modifiedTime
        : null;
    if (typeof modifiedTime === "string") return modifiedTime;
    logger.warn(
      { url: urlForLog(url) },
      `No modifiedTime in Drive API response`
    );
  } catch (e) {
    logger.warn(
      { url: urlForLog(url), err: e },
      `Drive API metadata request failed`
    );
  }
  return null;
}
