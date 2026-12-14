import { createV1Route } from "#v1/lib/create-v1-route.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { z } from "@hono/zod-openapi";
import {
  getPreviewImageRoute,
  respondWithSocialPreview,
} from "./get-preview-image.js";

export const PublicationSlugParamSchema = z.object({
  slug: z.string().openapi({
    param: { name: "slug", in: "path" },
    description: "The publication's slug.",
    example: "how-cells-divide",
  }),
});

export const getPreviewImageBySlugRoute = createV1Route({
  ...getPreviewImageRoute,
  path: "/p/{slug}/preview-image",
  summary: "Get a publication's social preview settings by slug",
  request: { params: PublicationSlugParamSchema },
});

export function getPreviewImageBySlugHandler(
  c: HandlerContext<typeof getPreviewImageBySlugRoute>
): HandlerReturnType<typeof getPreviewImageBySlugRoute> {
  const { slug } = c.req.valid("param");
  return respondWithSocialPreview(c, (repos) =>
    repos.publications.findBySlug(slug, { includeDeleted: false })
  );
}
