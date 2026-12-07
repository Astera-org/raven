import { ConfigError } from "#src/config.js";
import { type MediaImportErrorCode } from "#src/db/schema.js";
import { MalformedInputError } from "#src/lib/errors/malformed-input.js";
import {
  MediaDownloadBlockedError,
  MediaDownloadQuotaError,
  MediaTooLargeError,
  MediaTypeMismatchError,
  MediaUnavailableError,
  UnsupportedMediaError,
} from "#src/lib/errors/media-errors.js";

/**
 * What clients are told about a failed item. The item's `error` column keeps
 * the details, which can include URLs and server internals.
 */
export const MEDIA_IMPORT_ERROR_MESSAGES: Record<MediaImportErrorCode, string> =
  {
    unavailable:
      "The media couldn't be downloaded. Check that it still exists and is shared publicly.",
    unsupported: "The media's file type isn't supported.",
    "too-large":
      "The media is too large to copy. Compress it or host it elsewhere.",
    unreadable:
      "The media couldn't be read. It may be damaged, or not the type of file it claims to be.",
    "retries-exhausted":
      "The media couldn't be downloaded after several attempts. Its host may be unavailable, or the file may be too large.",
    failed: "The media couldn't be copied.",
    "media-type-mismatch":
      "The media's file type doesn't match its figure, e.g. a video in an image figure.",
    "download-blocked":
      "Google Drive won't let us download the media. Its owner may have turned off downloading for viewers, or it's a Google Docs, Sheets or Slides file rather than media.",
    "download-quota-exceeded":
      "Google Drive has blocked downloads of the media for up to a day, because it was downloaded too often. Try again later.",
  };

/**
 * Replaces the `unavailable` message for Google Drive media when the service
 * account can read files shared with it. Clients show the address from the
 * `share` option in the error's `resolutions`.
 */
export const DRIVE_UNAVAILABLE_SHARE_MESSAGE =
  "The media couldn't be downloaded. Check that it still exists, and share it with the service account or make it public.";

/**
 * Errors that retrying can't fix, and the code to fail the item with. Errors
 * of any other class are retried.
 */
const PERMANENT_ERRORS: [
  new (...args: never[]) => Error,
  MediaImportErrorCode,
][] = [
  [MediaUnavailableError, "unavailable"],
  [UnsupportedMediaError, "unsupported"],
  [MediaTooLargeError, "too-large"],
  [MalformedInputError, "unreadable"],
  [ConfigError, "failed"],
  [MediaTypeMismatchError, "media-type-mismatch"],
  [MediaDownloadBlockedError, "download-blocked"],
  [MediaDownloadQuotaError, "download-quota-exceeded"],
];

export function permanentMediaImportFailure(
  e: unknown
): { code: MediaImportErrorCode; reason: string } | null {
  for (const [ErrorClass, code] of PERMANENT_ERRORS) {
    if (e instanceof ErrorClass) return { code, reason: e.message };
  }
  return null;
}
