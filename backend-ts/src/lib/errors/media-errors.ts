import { ALLOWED_MEDIA_EXTENSIONS } from "#src/lib/media/allowed-media-extensions.js";

const MIB = 1024 * 1024;
const SUPPORTED_TYPES = [...ALLOWED_MEDIA_EXTENSIONS].sort().join(", ");

/**
 * Google Drive won't let Raven download the file: its owner turned off
 * downloading for viewers, or it's a Docs, Sheets or Slides file rather than
 * media.
 */
export class MediaDownloadBlockedError extends Error {
  override name = "MediaDownloadBlockedError";
}

/**
 * Google Drive blocked downloads of the file for up to a day, because it was
 * downloaded too often. That outlasts the import's retries.
 */
export class MediaDownloadQuotaError extends Error {
  override name = "MediaDownloadQuotaError";
}

/** The media is larger than the MEDIA_MAX_BYTES setting allows. */
export class MediaTooLargeError extends Error {
  override name = "MediaTooLargeError";

  constructor(
    public label: string,
    public maxBytes: number,
    options?: ErrorOptions
  ) {
    super(
      `${label} is larger than the limit of ${formatLimit(maxBytes)}.`,
      options
    );
  }
}

/** The media's content type doesn't fit its figure (e.g. HTML for an image). */
export class MediaTypeMismatchError extends Error {
  override name = "MediaTypeMismatchError";
}

/** The media source permanently can't be fetched (e.g. 404, private file). */
export class MediaUnavailableError extends Error {
  override name = "MediaUnavailableError";
}

export class UnsupportedMediaError extends Error {
  // A single unconditional super(): with parameter properties, tsc assigns
  // them before a super() nested in an if, which throws a ReferenceError.
  constructor(
    public ext: string | null,
    public url: string,
    options?: ErrorOptions
  ) {
    super(
      `${
        ext
          ? `Unsupported file type extension \`${ext}\` from url: ${url}`
          : `Unable to determine file type for url: ${url}`
      }. Supported types: ${SUPPORTED_TYPES}`,
      options
    );
  }
}

function formatLimit(bytes: number): string {
  return bytes % MIB === 0 ? `${bytes / MIB} MiB` : `${bytes} bytes`;
}
