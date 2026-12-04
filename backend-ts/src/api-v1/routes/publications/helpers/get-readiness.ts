import { type Publication, type Version } from "#src/db/schema.js";
import { type Repositories } from "#v1/db-repositories/index.js";
import { type DraftPublicationResponse } from "#v1/routes/publications/route-responses/publication.js";
import {
  type PublishablePublication,
  PublishablePublicationSchema,
} from "#v1/routes/publications/schemas/publishable-publication.js";
import {
  buildDraftPublicationResponse,
  buildDraftPublicationResponseFromIds,
} from "./build-get-publication-response.js";

/** For a caller that already loaded the publication and its draft. */
export async function getDraftResponseAndReadiness(
  publication: Publication,
  draft: Version
) {
  const response = await buildDraftPublicationResponse(publication, draft);
  return {
    publication: response,
    readiness: PublishablePublicationSchema.safeParse(response),
  };
}

export async function getPublicationResponseAndReadiness(
  publicationId: string,
  draftVersionId: string
): Promise<
  | {
      publication: DraftPublicationResponse;
      readiness: ReturnType<typeof PublishablePublicationSchema.safeParse>;
    }
  | {
      publication: undefined;
      readiness?: never;
    }
> {
  const publication = await buildDraftPublicationResponseFromIds(
    publicationId,
    draftVersionId
  );

  if (publication === undefined) {
    return { publication: undefined };
  }

  const readiness = PublishablePublicationSchema.safeParse(publication);

  return { publication, readiness };
}

export async function getReadiness(
  repos: Repositories,
  publicationId: string,
  draftVersionId: string,
  inputValues?: Partial<PublishablePublication>
) {
  // Same non-blocking publish-readiness echo as PUT — see the comment there.
  const [publication, version, contributorsList, linkedAssets] =
    await Promise.all([
      repos.publications.findById(publicationId),
      repos.versions.findById(draftVersionId),
      repos.contributors.listByVersionId(draftVersionId),
      repos.versions.listLinkedAssets(draftVersionId),
    ]);

  const readiness = PublishablePublicationSchema.safeParse({
    slug: publication?.slug,
    title: version?.title,
    subtitle: version?.subtitle,
    abstract: version?.abstract,
    body: version?.body,
    versionDesc: version?.versionDesc,
    doi: publication?.doi,
    license: publication?.license,
    contributors: contributorsList,
    linkedAssets,
    socialPostsEmbedSrc: publication?.socialPostsEmbedSrc,
    feedbackFormEmbedSrc: publication?.feedbackFormEmbedSrc,
    state: publication?.state,
    ...(inputValues ?? {}),
  });
  return readiness;
}
