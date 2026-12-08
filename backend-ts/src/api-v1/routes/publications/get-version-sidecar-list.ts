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
import { readableVersionNumber } from "./helpers/readable-version-number.js";
import { toSidecarSummary } from "./helpers/sidecar-response.js";
import { GetSidecarListQuerySchema } from "./route-requests/get-sidecar-list.js";
import { SidecarListResponseSchema } from "./route-responses/sidecar.js";
import {
  PublicationIdParamSchema,
  VersionNumberParamSchema,
} from "./schemas/sidecar.js";

export const getVersionSidecarListRoute = createV1Route({
  method: "get",
  path: "/id/{id}/versions/{versionNumber}/sidecars",
  tags: ["publications"],
  summary: "List a version's sidecars",
  description:
    "Summaries of the sidecars attached to one published version, without " +
    "their `data`. Public. A deleted publication that once had a " +
    "DOI-bearing version lists its last published version's sidecars " +
    "instead, whichever version was requested, as `GET " +
    ".../versions/{versionNumber}` does.",
  request: {
    params: z.object({
      id: PublicationIdParamSchema,
      versionNumber: VersionNumberParamSchema,
    }),
    query: GetSidecarListQuerySchema,
  },
  responses: {
    200: {
      description: "The version's sidecars.",
      content: { "application/json": { schema: SidecarListResponseSchema } },
    },
    404: {
      description:
        "No publication exists for the given ID, or it has no published " +
        "version with that number.",
      content: errorContent("publication", "version"),
    },
  },
});

export async function getVersionSidecarListHandler(
  c: HandlerContext<typeof getVersionSidecarListRoute>
): HandlerReturnType<typeof getVersionSidecarListRoute> {
  const repos = makeRepositories();
  const { id, versionNumber } = c.req.valid("param");
  const publication = await repos.publications.findById(id);
  const readableNumber =
    publication && readableVersionNumber(publication, versionNumber);
  if (!publication || readableNumber == null) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }

  const version = await repos.versions.findByVersionNumberOfPublication(
    publication.id,
    readableNumber
  );
  if (version?.state !== "PUBLISHED") {
    return c.json(
      applicationError({ version: { message: "Version not found" } }),
      404
    );
  }

  const { type, ...query } = c.req.valid("query");
  const { page, perPage, offset } = getPagination(query);
  const [rows, total] = await Promise.all([
    repos.sidecars.listByVersion(version.id, { type, perPage, offset }),
    repos.sidecars.countByVersion(version.id, { type }),
  ]);
  return c.json(
    {
      items: rows.map(toSidecarSummary),
      pagination: { total, page, perPage },
    },
    200
  );
}
