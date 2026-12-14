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
import { PublicationIdParamSchema } from "./schemas/sidecar.js";

export const getPreviewImageByIdRoute = createV1Route({
  ...getPreviewImageRoute,
  path: "/id/{id}/preview-image",
  summary: "Get a publication's social preview settings by ID",
  request: { params: z.object({ id: PublicationIdParamSchema }) },
});

export function getPreviewImageByIdHandler(
  c: HandlerContext<typeof getPreviewImageByIdRoute>
): HandlerReturnType<typeof getPreviewImageByIdRoute> {
  const { id } = c.req.valid("param");
  return respondWithSocialPreview(c, (repos) =>
    repos.publications.findById(id, { includeDeleted: false })
  );
}
