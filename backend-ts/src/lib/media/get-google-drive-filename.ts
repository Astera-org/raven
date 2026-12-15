import { MediaUnavailableError } from "#src/lib/errors/media-errors.js";
import {
  classifyDriveApiFailure,
  DriveAccess,
  driveApiFileUrl,
} from "#src/lib/google/drive-api.js";
import { createGoogleAuthFetch } from "#src/lib/google/google-auth-fetch.js";
import { getServiceAccountTokenProvider } from "#src/lib/google/service-account.js";
import { logger, urlForLog } from "#src/lib/logger.js";

export class DriveAccessError extends MediaUnavailableError {
  override name = "DriveAccessError";
}

/**
 * A Drive file the public URLs couldn't read, after a temporary failure to get
 * a token kept Raven from trying the Drive API. Not a MediaUnavailableError,
 * so the media worker retries it: the file may be shared with the service
 * account and readable once a token can be obtained.
 */
export class DriveAuthUnavailableError extends Error {
  override name = "DriveAuthUnavailableError";
}

/**
 * The error for a Drive file the public URLs couldn't read: retryable when
 * Raven only fell back to them because of a temporary token failure, and
 * otherwise a DriveAccessError.
 */
export function publicDriveAccessError(
  driveAccess: DriveAccess,
  message: string
): DriveAccessError | DriveAuthUnavailableError {
  if (driveAccess.authFailedTransiently) {
    return new DriveAuthUnavailableError(
      `${message} The server couldn't authenticate to Google Drive just now, so it couldn't check whether the file is shared with its service account.`
    );
  }
  return new DriveAccessError(message);
}

/**
 * Get a Google Drive file's name, from the Drive API when `driveAccess` is
 * via the API and otherwise by scraping the public file page.
 *
 * @param driveAccess - Shared with the file's other steps; chosen here if omitted
 */
export async function _getGoogleDriveFilename(
  fileId: string,
  driveAccess?: DriveAccess
): Promise<string | null> {
  driveAccess ??= await DriveAccess.choose();
  if (driveAccess.viaApi) {
    return getFilenameFromApi(fileId, driveAccess);
  }
  return scrapeFilenameFromPage(fileId, driveAccess);
}

async function getFilenameFromApi(
  fileId: string,
  driveAccess: DriveAccess
): Promise<string | null> {
  const apiUrl = driveApiFileUrl(fileId, { fields: "name" });
  try {
    const serviceAccount = getServiceAccountTokenProvider();
    const googleAuthFetch = createGoogleAuthFetch({ serviceAccount });
    const response = await googleAuthFetch(apiUrl, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const failure = await classifyDriveApiFailure(response);
      if (failure === "not-shared") {
        throw new DriveAccessError(
          `Google Drive file https://drive.google.com/file/d/${fileId}/view is not accessible. Share it with the service account or make it public.`
        );
      }
      if (failure === "api-disabled") {
        driveAccess.fallBackToPublicUrls();
        return await scrapeFilenameFromPage(fileId, driveAccess);
      }
      // Anything else surfaces again, and is handled, when downloading.
      throw new Error(`HTTP ${response.status}`);
    }

    const body: unknown = await response.json();
    const name =
      typeof body === "object" && body !== null && "name" in body
        ? body.name
        : null;
    if (typeof name === "string" && name.includes(".")) return name;
  } catch (e) {
    if (e instanceof DriveAccessError) throw e;
    logger.warn(
      { fileId, err: e },
      `Failed to get filename from the Drive API`
    );
  }

  return null;
}

async function scrapeFilenameFromPage(
  fileId: string,
  driveAccess: DriveAccess
): Promise<string | null> {
  const pageUrl = `https://drive.google.com/file/d/${fileId}/view`;
  try {
    const response = await fetch(pageUrl, {
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    if (
      response.url.includes("accounts.google.com") ||
      response.url.includes("ServiceLogin")
    ) {
      throw publicDriveAccessError(
        driveAccess,
        `Google Drive file ${pageUrl} is not publicly accessible.`
      );
    }

    const text = await response.text();

    const titleMatch = text.match(/<title>([^<]+)<\/title>/);
    if (titleMatch) {
      const title = titleMatch[1]!;
      // Match whole sign-in titles ("Google Drive: Sign-in", "Sign in -
      // Google Accounts"), not substrings, which real filenames such as
      // "login-demo.mp4" contain. A missed variant still fails at download.
      if (
        /^(?:Google Drive:\s*)?(?:sign[\s-]?in|log[\s-]?in)(?:\s*-\s*Google Accounts)?$/i.test(
          title.trim()
        )
      ) {
        throw publicDriveAccessError(
          driveAccess,
          `Google Drive file ${pageUrl} is not publicly accessible.`
        );
      }

      const filename = title.replace(/\s*-\s*Google Drive\s*$/, "").trim();
      if (filename && filename.includes(".")) return filename;
    }

    const metaMatch = text.match(/<meta property="og:title" content="([^"]+)"/);
    if (metaMatch) {
      const filename = metaMatch[1]!.trim();
      if (filename && filename.includes(".")) return filename;
    }
  } catch (e) {
    if (
      e instanceof DriveAccessError ||
      e instanceof DriveAuthUnavailableError
    ) {
      throw e;
    }
    logger.warn(
      { pageUrl: urlForLog(pageUrl) },
      `Failed to get filename from Drive page`
    );
  }

  return null;
}
