import { type Publication } from "#src/db/schema.js";
import { makeRepositories } from "#v1/db-repositories/index.js";
import { createV1Route } from "#v1/lib/create-v1-route.js";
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
import { SocialPreviewResponseSchema } from "./route-responses/social-preview.js";

export const getPreviewImageRoute = createV1Route({
  method: "get",
  path: "/{idOrSlug}/preview-image",
  tags: ["publications"],
  summary: "Get a publication's social preview settings",
  description:
    "What the image platforms show when a publication is shared should " +
    "contain. Clients draw the image from these settings; `type` names the " +
    "layout. A published publication's settings are public, a draft's need " +
    "view permission.",
  request: { params: PublicationIdOrSlugParamSchema },
  responses: {
    200: {
      description: "The preview settings.",
      content: { "application/json": { schema: SocialPreviewResponseSchema } },
    },
    403: {
      description: "The publication is a draft the caller can't view.",
      content: errorContent("auth"),
    },
    404: {
      description: "No publication exists for the given id or slug.",
      content: errorContent("publication"),
    },
  },
});

export function getPreviewImageHandler(
  c: HandlerContext<typeof getPreviewImageRoute>
): HandlerReturnType<typeof getPreviewImageRoute> {
  const { idOrSlug } = c.req.valid("param");
  return respondWithSocialPreview(c, (repos) =>
    repos.publications.findByIdOrSlug(idOrSlug, { includeDeleted: false })
  );
}

/** What the shared handler uses; the routes differ only in their params. */
export type SocialPreviewGetContext = Pick<
  HandlerContext<typeof getPreviewImageRoute>,
  "json" | "header" | "var"
>;

/** Shared by the routes that find the publication by id, slug, or either. */
export async function respondWithSocialPreview(
  c: SocialPreviewGetContext,
  findPublication: (
    repos: ReturnType<typeof makeRepositories>
  ) => Promise<Publication | null | undefined>
): HandlerReturnType<typeof getPreviewImageRoute> {
  const repos = makeRepositories();
  const publication = await findPublication(repos);
  if (!publication) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }

  if (publication.state === "DRAFT") {
    c.header("Cache-Control", "private, no-cache");
    const canView = await repos.publications.canViewDraft(
      c.var.user?.id ?? null,
      publication.id,
      publication.ownerId
    );
    if (!canView) {
      return c.json(
        applicationError({ auth: { message: "Permission denied" } }),
        403
      );
    }
  }
  return c.json(buildSocialPreviewResponse(publication), 200);
}
