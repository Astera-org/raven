import { createV1Route } from "#v1/lib/create-v1-route.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { z } from "@hono/zod-openapi";
import {
  putPreviewImageRoute,
  replaceSocialPreview,
} from "./put-preview-image.js";
import { PublicationIdParamSchema } from "./schemas/sidecar.js";

export const putPreviewImageByIdRoute = createV1Route({
  ...putPreviewImageRoute,
  path: "/id/{id}/preview-image",
  summary: "Replace a publication's social preview settings by ID",
  request: {
    ...putPreviewImageRoute.request,
    params: z.object({ id: PublicationIdParamSchema }),
  },
});

export function putPreviewImageByIdHandler(
  c: HandlerContext<typeof putPreviewImageByIdRoute>
): HandlerReturnType<typeof putPreviewImageByIdRoute> {
  const { id } = c.req.valid("param");
  return replaceSocialPreview(c, c.req.valid("json"), (repos) =>
    repos.publications.findById(id, { includeDeleted: false })
  );
}
