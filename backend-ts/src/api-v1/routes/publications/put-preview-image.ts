import { type Publication } from "#src/db/schema.js";
import { prepareSocialPreview } from "#src/lib/social-preview/social-preview.js";
import { makeRepositories } from "#v1/db-repositories/index.js";
import { createAuthedRoute } from "#v1/lib/create-authed-route.js";
import {
  applicationError,
  errorContent,
} from "#v1/lib/route-responses/error-content.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { buildSocialPreviewResponse } from "./helpers/build-social-preview-response.js";
import { PublicationIdOrSlugParamSchema } from "./route-requests/get-publication-doi.js";
import {
  type PutPreviewImageBody,
  PutPreviewImageBodySchema,
} from "./route-requests/put-preview-image.js";
import { SocialPreviewResponseSchema } from "./route-responses/social-preview.js";

export const putPreviewImageRoute = createAuthedRoute({
  method: "put",
  path: "/{idOrSlug}/preview-image",
  tags: ["publications"],
  summary: "Replace a publication's social preview settings",
  description:
    "Replaces what the publication's preview image shows; fields left out " +
    "are cleared. It applies to the publication, not a version, so it " +
    "takes effect without releasing a new version. Removed publications " +
    "are not found.",
  request: {
    params: PublicationIdOrSlugParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: PutPreviewImageBodySchema } },
    },
  },
  responses: {
    200: {
      description: "The settings were replaced.",
      content: {
        "application/json": { schema: SocialPreviewResponseSchema },
      },
    },
    400: {
      description:
        "`previewFigureUrl` isn't a file we store, or the file doesn't exist.",
      content: errorContent("previewFigureUrl"),
    },
    403: {
      description:
        "The authenticated user does not have edit permission on this " +
        "publication.",
      content: errorContent("auth"),
    },
    404: {
      description: "No publication exists for the given id or slug.",
      content: errorContent("publication"),
    },
  },
});

export function putPreviewImageHandler(
  c: HandlerContext<typeof putPreviewImageRoute>
): HandlerReturnType<typeof putPreviewImageRoute> {
  const { idOrSlug } = c.req.valid("param");
  return replaceSocialPreview(c, c.req.valid("json"), (repos) =>
    repos.publications.findByIdOrSlug(idOrSlug, { includeDeleted: false })
  );
}

/** What the shared handler uses; the routes differ only in their params. */
export type SocialPreviewPutContext = Pick<
  HandlerContext<typeof putPreviewImageRoute>,
  "json" | "var"
>;

/** Shared by the routes that find the publication by id, slug, or either. */
export async function replaceSocialPreview(
  c: SocialPreviewPutContext,
  socialPreview: PutPreviewImageBody,
  findPublication: (
    repos: ReturnType<typeof makeRepositories>
  ) => Promise<Publication | null | undefined>
): HandlerReturnType<typeof putPreviewImageRoute> {
  const repos = makeRepositories();
  const publication = await findPublication(repos);
  if (!publication) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }
  if (
    !(await repos.publications.canEdit(
      c.var.user.id,
      publication.id,
      publication.ownerId
    ))
  ) {
    return c.json(
      applicationError({ auth: { message: "Permission denied" } }),
      403
    );
  }

  const prepared = await prepareSocialPreview(socialPreview);
  if (!prepared.ok) {
    return c.json(
      applicationError({
        previewFigureUrl: { message: prepared.figureError },
      }),
      400
    );
  }
  const { settings } = prepared;

  await repos.publications.update(publication.id, { socialPreview: settings });
  return c.json(
    buildSocialPreviewResponse({ ...publication, socialPreview: settings }),
    200
  );
}
