import { logger } from "#src/lib/logger.js";
import type { ServiceAccountTokenFailure } from "./service-account-token.js";
import { getServiceAccountTokenProvider } from "./service-account.js";

/** How long to use public URLs after finding the Drive API disabled. */
const API_DISABLED_RECHECK_MS = 10 * 60 * 1000;

let apiDisabledUntil = 0;

/**
 * Whether Drive files should be read through the Drive API (true) or the
 * public drive.google.com URLs (false).
 *
 * True only when the service account can get a token right now, and the API
 * wasn't recently found disabled. The API serves nothing without
 * credentials, so without a token public files would fail too. A temporary
 * token failure also gives false; use DriveAccess to tell it apart.
 */
export async function canUseDriveApi(): Promise<boolean> {
  return (await DriveAccess.choose()).viaApi;
}

/**
 * Records that the Drive API is disabled in the service account's project,
 * so callers use the public URLs until it's rechecked. Enabling it is a
 * deployment fix, so this logs an error.
 */
export function markDriveApiDisabled(): void {
  apiDisabledUntil = Date.now() + API_DISABLED_RECHECK_MS;
  logger.error(
    { clientEmail: getServiceAccountTokenProvider()?.clientEmail },
    "The Google Drive API is disabled in the service account's project. " +
      "Enable it to read private Drive files; using public URLs until then."
  );
}

/**
 * How one Drive file is accessed: through the Drive API or the public URLs.
 * Shared by every step that reads the file (version id, filename, download)
 * so they check for a token once and agree. A step that finds the API
 * disabled falls back to the public URLs for the steps after it.
 */
export class DriveAccess {
  private constructor(
    private api: boolean,
    private readonly tokenFailure: ServiceAccountTokenFailure | null
  ) {}

  static async choose(): Promise<DriveAccess> {
    // With the API disabled, a token wouldn't help, so none is requested.
    if (Date.now() < apiDisabledUntil) return new DriveAccess(false, null);

    const serviceAccount = getServiceAccountTokenProvider();
    if (!serviceAccount) return new DriveAccess(false, null);

    const token = await serviceAccount.getAccessToken();
    return token.ok
      ? new DriveAccess(true, null)
      : new DriveAccess(false, token.error);
  }

  /** True while this file's requests go through the Drive API. */
  get viaApi(): boolean {
    return this.api;
  }

  /**
   * True when the public URLs were chosen only because getting a token failed
   * in a way that may clear up on its own. A private file that fails through
   * the public URLs may then work through the API on a later attempt.
   */
  get authFailedTransiently(): boolean {
    return this.tokenFailure?.retryable ?? false;
  }

  /**
   * Switches this file to the public URLs after finding the Drive API
   * disabled, and marks the API disabled process-wide (see
   * markDriveApiDisabled).
   */
  fallBackToPublicUrls(): void {
    this.api = false;
    markDriveApiDisabled();
  }
}

/** Forgets that the Drive API was found disabled. */
export function resetDriveApiStateForTests(): void {
  apiDisabledUntil = 0;
}

export function driveApiFileUrl(
  fileId: string,
  params: Record<string, string>
): string {
  const query = new URLSearchParams({ ...params, supportsAllDrives: "true" });
  return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${query}`;
}

/**
 * Why a Drive API request failed:
 * - `not-shared`: the file doesn't exist or isn't shared with the service
 *   account. Drive answers 404 for both.
 * - `api-disabled`: the Drive API isn't enabled in the service account's
 *   project.
 * - `rate-limited`: retrying later should work.
 * - `not-downloadable`: the owner turned off downloads for viewers, or it's a
 *   Google Docs, Sheets or Slides file rather than media.
 * - `quota-exceeded`: Drive blocked downloads of the file for up to a day,
 *   because it was downloaded too often.
 */
export type DriveApiFailure =
  | "not-shared"
  | "api-disabled"
  | "rate-limited"
  | "not-downloadable"
  | "quota-exceeded";

const REASON_FAILURES: Record<string, DriveApiFailure> = {
  accessNotConfigured: "api-disabled",
  SERVICE_DISABLED: "api-disabled",
  rateLimitExceeded: "rate-limited",
  userRateLimitExceeded: "rate-limited",
  sharingRateLimitExceeded: "rate-limited",
  dailyLimitExceeded: "rate-limited",
  RATE_LIMIT_EXCEEDED: "rate-limited",
  cannotDownloadFile: "not-downloadable",
  fileNotDownloadable: "not-downloadable",
  downloadQuotaExceeded: "quota-exceeded",
};

/**
 * Classifies a failed Drive API response from the `reason`s in its error
 * body, which it reads. Returns null for failures that aren't Drive-specific,
 * such as 5xx, which callers handle like any other HTTP error.
 */
export async function classifyDriveApiFailure(
  response: Response
): Promise<DriveApiFailure | null> {
  if (response.status === 404) {
    void response.body?.cancel();
    return "not-shared";
  }
  if (response.status !== 403 && response.status !== 429) {
    void response.body?.cancel();
    return null;
  }

  const body: unknown = await response.json().catch(() => null);
  for (const reason of errorReasons(body)) {
    const failure = REASON_FAILURES[reason];
    if (failure) return failure;
  }
  // Other 403s (`insufficientFilePermissions`, `forbidden`, domain policies)
  // are treated as not shared, which sharing the file usually fixes.
  return response.status === 429 ? "rate-limited" : "not-shared";
}

/**
 * Collects reasons from both places Google puts them: `errors[].reason`
 * (e.g. `accessNotConfigured`) and `details[].reason` (e.g.
 * `SERVICE_DISABLED`).
 */
function errorReasons(body: unknown): string[] {
  if (!isObject(body) || !isObject(body.error)) return [];
  const { errors, details } = body.error;
  return [errors, details]
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .map((entry: unknown) => (isObject(entry) ? entry.reason : undefined))
    .filter((reason): reason is string => typeof reason === "string");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
