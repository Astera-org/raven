import { getConfig } from "#src/config.js";
import { _isObjectInS3 } from "#src/lib/media/is-object-in-s3.js";
import { _s3BucketName } from "#src/lib/media/s3-bucket-name.js";
import { _s3PublicBaseUrl } from "#src/lib/media/s3-public-url.js";
import { apiOrigin } from "#v1/lib/api-origin.js";
import { stat } from "node:fs/promises";
import { join, normalize } from "node:path";

const FILES_PATH = "/api/v1/files/";

/**
 * Where a preview figure lives. Only our own storage is accepted, so clients
 * that draw the preview never fetch a URL we don't control. `url` is absolute,
 * so clients on another origin can fetch it.
 */
export type PreviewImageSource = { url: string } & (
  { kind: "media"; key: string } | { kind: "file"; path: string }
);

/** Null when `url` isn't one of our media objects or `/api/v1/files` files. */
export function resolvePreviewImageSource(
  url: string
): PreviewImageSource | null {
  const cfg = getConfig();

  if (cfg.AWS_S3_BUCKET_NAME) {
    const mediaBase = `${_s3PublicBaseUrl(_s3BucketName())}/`;
    if (url.startsWith(mediaBase)) {
      const key = decodePath(url.slice(mediaBase.length));
      return key && !key.split("/").includes("..")
        ? { kind: "media", key, url }
        : null;
    }
  }

  const filesUrl = `${apiOrigin(cfg)}${FILES_PATH}`;
  const filesPrefix = [filesUrl, FILES_PATH].find((prefix) =>
    url.startsWith(prefix)
  );
  if (!filesPrefix) return null;

  const encodedRelative = url.slice(filesPrefix.length);
  const relative = decodePath(encodedRelative.split(/[?#]/)[0]!);
  if (!relative || relative.split(/[\\/]/).includes("..")) return null;
  const imgDir = normalize(cfg.IMG_DIR);
  const path = normalize(join(imgDir, relative));
  return path.startsWith(imgDir)
    ? { kind: "file", path, url: `${filesUrl}${encodedRelative}` }
    : null;
}

export async function existsPreviewImage(
  source: PreviewImageSource
): Promise<boolean> {
  if (source.kind === "media") return _isObjectInS3(source.key);
  try {
    return (await stat(source.path)).isFile();
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return false;
    throw e;
  }
}

function decodePath(path: string): string | null {
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}
