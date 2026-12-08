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
import { z } from "@hono/zod-openapi";
import {
  hasReadableSidecars,
  isSidecarOfPublication,
} from "./helpers/sidecar-access.js";
import { toSidecar } from "./helpers/sidecar-response.js";
import { SidecarSchema } from "./route-responses/sidecar.js";
import {
  PublicationIdParamSchema,
  SidecarIdParamSchema,
} from "./schemas/sidecar.js";

export const getSidecarRoute = createV1Route({
  method: "get",
  path: "/id/{id}/sidecars/{sidecarId}",
  tags: ["publications"],
  summary: "Get a sidecar",
  description: "One sidecar of the publication, with its `data`. Public.",
  request: {
    params: z.object({
      id: PublicationIdParamSchema,
      sidecarId: SidecarIdParamSchema,
    }),
  },
  responses: {
    200: {
      description: "The sidecar.",
      content: { "application/json": { schema: SidecarSchema } },
    },
    404: {
      description:
        "No publication exists for the given ID, or it has no sidecar with " +
        "that ID.",
      content: errorContent("publication", "sidecar"),
    },
  },
});

export async function getSidecarHandler(
  c: HandlerContext<typeof getSidecarRoute>
): HandlerReturnType<typeof getSidecarRoute> {
  const repos = makeRepositories();
  const { id, sidecarId } = c.req.valid("param");
  const publication = await repos.publications.findById(id);
  if (!publication || !hasReadableSidecars(publication)) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }

  const sidecar = await repos.sidecars.findById(sidecarId);
  if (!sidecar || !isSidecarOfPublication(sidecar, publication.id)) {
    return c.json(
      applicationError({ sidecar: { message: "Sidecar not found" } }),
      404
    );
  }
  return c.json(toSidecar(sidecar), 200);
}
