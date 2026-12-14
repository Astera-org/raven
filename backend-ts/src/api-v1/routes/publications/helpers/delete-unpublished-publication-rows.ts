import { type Publication } from "#src/db/schema.js";
import { type TxRepositories } from "#v1/db-repositories/index.js";

/**
 * Hard-deletes a publication that was never published, with all its
 * versions, and soft-deletes the media assets nothing else links to. Returns
 * the DOIs to delete at DataCite afterwards. The caller holds the
 * publication's row lock and has checked that no version was published.
 */
export async function deleteUnpublishedPublicationRows(
  tx: TxRepositories,
  publication: Publication
): Promise<string[]> {
  const dois = [
    ...(publication.doi ? [publication.doi] : []),
    ...(await tx.versions.listDois(publication.id)),
  ];
  const versionIds = await tx.versions.listIdsByPublication(publication.id);
  const mediaAssetIds =
    await tx.versions.listLinkedMediaAssetIdsForUpdate(versionIds);
  await tx.publications.delete(publication.id);
  await tx.versions.softDeleteUnlinkedMediaAssets(mediaAssetIds);
  return dois;
}
