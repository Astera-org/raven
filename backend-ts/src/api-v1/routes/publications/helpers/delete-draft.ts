import { withPublicationDoiLock } from "#src/lib/publication-doi-lock.js";
import { type Repositories } from "#v1/db-repositories/index.js";
import { deleteDoisOrLog } from "./delete-dois-or-log.js";
import { deleteUnpublishedPublicationRows } from "./delete-unpublished-publication-rows.js";

/**
 * Hard-deletes the publication's draft, with its DataCite DOI. If no version
 * was ever published, the whole publication goes instead. Returns false if
 * there's no draft. Throws `DoiLockTimeoutError` while another DOI operation
 * runs for the publication.
 *
 * The rows go before the DOIs: publishing commits before it touches DataCite,
 * so deleting the DOIs first could leave a concurrently published version
 * without its DOI. The DOI lock keeps `post-doi` from minting in between.
 */
export async function deleteDraft({
  repos,
  publicationId,
}: {
  repos: Repositories;
  publicationId: string;
}): Promise<boolean> {
  return withPublicationDoiLock(publicationId, async () => {
    const dois = await repos.transaction(async (tx) => {
      const publication = await tx.publications.findForUpdate(publicationId);
      if (!publication) return null;
      const draftId = await tx.versions.findDraftIdByPubId(publicationId);
      const draft = draftId ? await tx.versions.findForUpdate(draftId) : null;
      // A publish may have finished while we waited for the locks.
      if (draft?.state !== "DRAFT") return null;

      if (!(await tx.versions.hasPublished(publicationId))) {
        return deleteUnpublishedPublicationRows(tx, publication);
      }

      const mediaAssetIds = await tx.versions.listLinkedMediaAssetIdsForUpdate([
        draft.id,
      ]);
      await tx.versions.deleteDraft(draft.id);
      await tx.versions.softDeleteUnlinkedMediaAssets(mediaAssetIds);
      return draft.doi ? [draft.doi] : [];
    });
    if (dois === null) return false;

    await deleteDoisOrLog({ publicationId, dois });
    return true;
  });
}
