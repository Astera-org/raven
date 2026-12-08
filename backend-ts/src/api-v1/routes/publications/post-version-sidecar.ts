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
import { toSidecar } from "./helpers/sidecar-response.js";
import { PostVersionSidecarBodySchema } from "./route-requests/post-version-sidecar.js";
import { SidecarSchema } from "./route-responses/sidecar.js";
import {
  PublicationIdParamSchema,
  VersionNumberParamSchema,
} from "./schemas/sidecar.js";

export const postVersionSidecarRoute = createAuthedRoute({
  method: "post",
  path: "/id/{id}/versions/{versionNumber}/sidecars",
  tags: ["publications"],
  summary: "Attach a sidecar to a published version",
  description:
    "Attaches client-defined data to a published version. A version can " +
    "have several sidecars, of the same type or not. Sidecars stay with " +
    "their version: a new draft starts without them.",
  request: {
    params: z.object({
      id: PublicationIdParamSchema,
      versionNumber: VersionNumberParamSchema,
    }),
    body: {
      required: true,
      content: {
        "application/json": { schema: PostVersionSidecarBodySchema },
      },
    },
  },
  responses: {
    201: {
      description: "The sidecar was attached.",
      headers: z.object({
        Location: z.string().openapi({
          description: "The new sidecar, `.../id/{id}/sidecars/{sidecarId}`.",
        }),
      }),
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
        "No publication exists for the given ID, or it has no published " +
        "version with that number.",
      content: errorContent("publication", "version"),
    },
  },
});

export async function postVersionSidecarHandler(
  c: HandlerContext<typeof postVersionSidecarRoute>
): HandlerReturnType<typeof postVersionSidecarRoute> {
  const repos = makeRepositories();
  const { id, versionNumber } = c.req.valid("param");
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

  const version = await repos.versions.findByVersionNumberOfPublication(
    publication.id,
    versionNumber
  );
  if (version?.state !== "PUBLISHED") {
    return c.json(
      applicationError({ version: { message: "Version not found" } }),
      404
    );
  }

  const { type, data } = c.req.valid("json");
  const sidecar = await repos.sidecars.create({
    versionId: version.id,
    sidecarType: type,
    sidecarData: data,
  });
  return c.json(toSidecar(sidecar), 201, {
    Location: `/api/v1/publications/id/${publication.id}/sidecars/${sidecar.id}`,
  });
}
