import { withPublicationDoiLock } from "#src/lib/publication-doi-lock.js";
import { type Repositories } from "#v1/db-repositories/index.js";
import { deleteDoisOrLog } from "./delete-dois-or-log.js";
import { deleteUnpublishedPublicationRows } from "./delete-unpublished-publication-rows.js";

/**
 * Hard-deletes a publication that was never published, with its DataCite
 * DOIs. Returns "published", changing nothing, if any version was published,
 * so the caller can soft-delete it instead. Throws `DoiLockTimeoutError` while
 * another DOI operation runs for the publication. See `deleteDraft` for why
 * the rows go before the DOIs.
 */
export async function deleteUnpublishedPublication({
  repos,
  publicationId,
}: {
  repos: Repositories;
  publicationId: string;
}): Promise<"deleted" | "published" | "not-found"> {
  return withPublicationDoiLock(publicationId, async () => {
    const dois = await repos.transaction(async (tx) => {
      const publication = await tx.publications.findForUpdate(publicationId);
      if (!publication) return "not-found" as const;
      if (await tx.versions.hasPublished(publicationId)) {
        return "published" as const;
      }
      return deleteUnpublishedPublicationRows(tx, publication);
    });
    if (typeof dois === "string") return dois;

    await deleteDoisOrLog({ publicationId, dois });
    return "deleted";
  });
}
