import { type Publication, type User, type Version } from "#src/db/schema.js";
import { dbDateToIso8601 } from "#src/lib/dates.js";
import { normalizeSocialPreview } from "#src/lib/social-preview/social-preview.js";
import { type ContributorRow } from "#v1/db-repositories/contributors-repository.js";
import { type VersionListItemRow } from "#v1/db-repositories/versions-repository.js";
import { buildGetPublicationResponse } from "#v1/routes/publications/helpers/build-get-publication-response.js";

/**
 * The admin view of a publication at `version`: the public response plus
 * contributor usernames, every listed version with its state, the
 * publication's comment count in every state, its stored DOI metadata, its
 * social preview settings, the version's import document format and
 * timestamps, and the publication's owner.
 * Shared by the detail, version and update routes so all return the same
 * shape.
 */
export async function buildAdminPublicationResponse(
  pub: Publication,
  version: Version,
  {
    versionRows,
    contributorRows,
    commentsCount,
    owner,
  }: {
    versionRows: VersionListItemRow[];
    contributorRows: ContributorRow[];
    commentsCount: number;
    owner: User | null;
  }
) {
  const publication = await buildGetPublicationResponse(pub, version, {
    versionRows,
    contributorRows,
  });
  return {
    ...publication,
    state: pub.state,
    contributors: contributorRows,
    commentsCount,
    doiMetadata: pub.doiMetadata,
    socialPreview: normalizeSocialPreview(pub.socialPreview),
    importDocumentFormat: version.importDocumentFormat,
    versionCreatedAt: dbDateToIso8601(version.createdAt),
    versionUpdatedAt: dbDateToIso8601(version.updatedAt),
    owner: owner && {
      id: owner.id,
      username: owner.username,
      firstName: owner.firstName,
      lastName: owner.lastName,
      avatar: owner.image,
    },
    versions: versionRows.map(
      ({ currentImportId: _currentImportId, ...v }) => ({
        ...v,
        createdAt: dbDateToIso8601(v.createdAt),
      })
    ),
  };
}
