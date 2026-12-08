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
import { z } from "@hono/zod-openapi";
import { isSidecarOfPublication } from "./helpers/sidecar-access.js";
import { toSidecar } from "./helpers/sidecar-response.js";
import { PatchSidecarBodySchema } from "./route-requests/patch-sidecar.js";
import { SidecarSchema } from "./route-responses/sidecar.js";
import {
  PublicationIdParamSchema,
  SidecarIdParamSchema,
} from "./schemas/sidecar.js";

export const patchSidecarRoute = createAuthedRoute({
  method: "patch",
  path: "/id/{id}/sidecars/{sidecarId}",
  tags: ["publications"],
  summary: "Update a sidecar",
  description:
    "Changes a sidecar's `type`, its `data`, or both. Fields left out are " +
    "unchanged; `data` replaces the stored value whole.",
  request: {
    params: z.object({
      id: PublicationIdParamSchema,
      sidecarId: SidecarIdParamSchema,
    }),
    body: {
      required: true,
      content: { "application/json": { schema: PatchSidecarBodySchema } },
    },
  },
  responses: {
    200: {
      description: "The updated sidecar.",
      content: { "application/json": { schema: SidecarSchema } },
    },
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

export async function patchSidecarHandler(
  c: HandlerContext<typeof patchSidecarRoute>
): HandlerReturnType<typeof patchSidecarRoute> {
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

  const { type, data } = c.req.valid("json");
  const updated = await repos.sidecars.update(sidecar.id, {
    ...(type !== undefined && { sidecarType: type }),
    ...(data !== undefined && { sidecarData: data }),
  });
  if (!updated) {
    return c.json(
      applicationError({ sidecar: { message: "Sidecar not found" } }),
      404
    );
  }
  return c.json(toSidecar(updated), 200);
}
