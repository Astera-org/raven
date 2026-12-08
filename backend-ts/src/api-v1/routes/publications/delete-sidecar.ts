import { makeRepositories } from "#v1/db-repositories/index.js";
import { createAuthedRoute } from "#v1/lib/create-authed-route.js";
import {
  applicationError,
  errorContent,
} from "#v1/lib/route-responses/error-content.js";
import { noContentResponse } from "#v1/lib/route-responses/no-content.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { z } from "@hono/zod-openapi";
import { isSidecarOfPublication } from "./helpers/sidecar-access.js";
import {
  PublicationIdParamSchema,
  SidecarIdParamSchema,
} from "./schemas/sidecar.js";

export const deleteSidecarRoute = createAuthedRoute({
  method: "delete",
  path: "/id/{id}/sidecars/{sidecarId}",
  tags: ["publications"],
  summary: "Delete a sidecar",
  request: {
    params: z.object({
      id: PublicationIdParamSchema,
      sidecarId: SidecarIdParamSchema,
    }),
  },
  responses: {
    204: { description: "The sidecar was deleted." },
    403: {
      description:
        "The authenticated user does not have edit permission on this " +
        "publication.",
      content: errorContent("auth"),
    },
    404: {
      description:
        "No publication exists for the given ID, or it has no sidecar with " +
        "that ID.",
      content: errorContent("publication", "sidecar"),
    },
  },
});

export async function deleteSidecarHandler(
  c: HandlerContext<typeof deleteSidecarRoute>
): HandlerReturnType<typeof deleteSidecarRoute> {
  const repos = makeRepositories();
  const { id, sidecarId } = c.req.valid("param");
  const publication = await repos.publications.findById(id, {
    includeDeleted: false,
  });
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

  const sidecar = await repos.sidecars.findById(sidecarId);
  if (!sidecar || !isSidecarOfPublication(sidecar, publication.id)) {
    return c.json(
      applicationError({ sidecar: { message: "Sidecar not found" } }),
      404
    );
  }

  await repos.sidecars.delete(sidecar.id);
  return noContentResponse(c);
}
