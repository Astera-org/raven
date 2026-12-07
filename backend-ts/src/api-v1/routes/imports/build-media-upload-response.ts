import { type MediaImportItem } from "#src/db/schema.js";
import { _extractGoogleDriveId } from "#src/lib/media/extract-google-drive-id.js";
import {
  DRIVE_UNAVAILABLE_SHARE_MESSAGE,
  MEDIA_IMPORT_ERROR_MESSAGES,
} from "#src/lib/media/media-import-errors.js";
import { offersSharing } from "#v1/lib/get-google-access-options.js";
import { type AccessOption } from "#v1/lib/route-responses/access-option.js";
import { type MediaUploadItemResponse } from "./route-responses/get-import-response-schema.js";

/**
 * @param driveAccessOptions - How to let the server read a private Google
 *   Drive file, offered for Drive media that couldn't be downloaded.
 */
export function buildMediaUploadResponse(
  item: Omit<MediaImportItem, "data">,
  driveAccessOptions: AccessOption[]
): MediaUploadItemResponse {
  const { source } = item.media;
  // Items that failed before error codes were recorded have none.
  const errorCode = item.errorCode ?? "failed";
  const resolutions =
    errorCode === "unavailable" &&
    source.type === "url" &&
    _extractGoogleDriveId(source.url) !== null &&
    driveAccessOptions.length > 0
      ? driveAccessOptions
      : undefined;
  return {
    id: item.id,
    ref: item.ref,
    status: item.status,
    url: item.status === "completed" ? item.s3Url : null,
    source:
      source.type === "url"
        ? { type: "url", url: source.url }
        : {
            type: "bytes",
            filename: source.filename,
            mimeType: source.mimeType,
          },
    error:
      item.status === "failed"
        ? {
            code: errorCode,
            message:
              resolutions && offersSharing(resolutions)
                ? DRIVE_UNAVAILABLE_SHARE_MESSAGE
                : MEDIA_IMPORT_ERROR_MESSAGES[errorCode],
            ...(resolutions ? { resolutions } : {}),
          }
        : null,
  };
}
