import { deleteDraftDois } from "#src/lib/datacite/client.js";
import { logger } from "#src/lib/logger.js";

/**
 * Deletes draft DOIs at DataCite after their rows are gone, trying every one.
 * Failures are only logged: the request has already succeeded, and an
 * unreachable draft DOI is clutter at DataCite, not a broken link.
 */
export async function deleteDoisOrLog({
  publicationId,
  dois,
}: {
  publicationId: string;
  dois: string[];
}): Promise<void> {
  const failed: string[] = [];
  for (const doi of dois) {
    if (!(await deleteDraftDois([doi]))) failed.push(doi);
  }
  if (failed.length === 0) return;
  // The rows are gone, so this log is the only record of these DOIs.
  logger.error(
    { publicationId, dois: failed },
    "Failed to delete draft DOIs at DataCite; delete them by hand"
  );
}
