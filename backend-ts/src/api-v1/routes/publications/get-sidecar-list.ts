import { getPagination } from "#src/lib/utils/get-pagination.js";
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
import { hasReadableSidecars } from "./helpers/sidecar-access.js";
import { toSidecarSummary } from "./helpers/sidecar-response.js";
import { GetSidecarListQuerySchema } from "./route-requests/get-sidecar-list.js";
import { SidecarListResponseSchema } from "./route-responses/sidecar.js";
import { PublicationIdParamSchema } from "./schemas/sidecar.js";

export const getSidecarListRoute = createV1Route({
  method: "get",
  path: "/id/{id}/sidecars",
  tags: ["publications"],
  summary: "List a publication's sidecars",
  description:
    "Summaries of the sidecars on every published version of the " +
    "publication, without their `data`. Each names the version it is " +
    "attached to; whether a sidecar applies to that version only or to the " +
    "whole publication is up to the client. Public.",
  request: {
    params: z.object({ id: PublicationIdParamSchema }),
    query: GetSidecarListQuerySchema,
  },
  responses: {
    200: {
      description: "The publication's sidecars.",
      content: { "application/json": { schema: SidecarListResponseSchema } },
    },
    404: {
      description: "No publication exists for the given ID.",
      content: errorContent("publication"),
    },
  },
});

export async function getSidecarListHandler(
  c: HandlerContext<typeof getSidecarListRoute>
): HandlerReturnType<typeof getSidecarListRoute> {
  const repos = makeRepositories();
  const { id } = c.req.valid("param");
  const publication = await repos.publications.findById(id);
  if (!publication || !hasReadableSidecars(publication)) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }

  const { type, ...query } = c.req.valid("query");
  const { page, perPage, offset } = getPagination(query);
  const [rows, total] = await Promise.all([
    repos.sidecars.listByPublication(publication.id, { type, perPage, offset }),
    repos.sidecars.countByPublication(publication.id, { type }),
  ]);
  return c.json(
    {
      items: rows.map(toSidecarSummary),
      pagination: { total, page, perPage },
    },
    200
  );
}
