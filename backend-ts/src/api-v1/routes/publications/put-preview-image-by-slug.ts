import { createV1Route } from "#v1/lib/create-v1-route.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { PublicationSlugParamSchema } from "./get-preview-image-by-slug.js";
import {
  putPreviewImageRoute,
  replaceSocialPreview,
} from "./put-preview-image.js";

export const putPreviewImageBySlugRoute = createV1Route({
  ...putPreviewImageRoute,
  path: "/p/{slug}/preview-image",
  summary: "Replace a publication's social preview settings by slug",
  request: {
    ...putPreviewImageRoute.request,
    params: PublicationSlugParamSchema,
  },
});

export function putPreviewImageBySlugHandler(
  c: HandlerContext<typeof putPreviewImageBySlugRoute>
): HandlerReturnType<typeof putPreviewImageBySlugRoute> {
  const { slug } = c.req.valid("param");
  return replaceSocialPreview(c, c.req.valid("json"), (repos) =>
    repos.publications.findBySlug(slug, { includeDeleted: false })
  );
}
