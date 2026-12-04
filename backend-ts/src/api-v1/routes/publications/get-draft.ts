import { makeRepositories } from "#v1/db-repositories/index.js";
import { createV1Route } from "#v1/lib/create-v1-route.js";
import { ulidSchema } from "#v1/lib/schemas/ulid-schema.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { z } from "@hono/zod-openapi";
import {
  getPublicationDraftRoute,
  respondWithDraft,
} from "./get-publication-draft.js";

export const getDraftRoute = createV1Route({
  ...getPublicationDraftRoute,
  path: "/id/{id}/draft",
  stability: "stable",
  description:
    "Deprecated: use `GET .../{idOrSlug}/draft`. Response formats and " +
    "status codes match it, but this route resolves only a publication ID, " +
    "with no fallback to a slug.",
  deprecated: true,
  request: {
    params: z.object({ id: ulidSchema({ fieldName: "id" }) }),
  },
  responses: {
    ...getPublicationDraftRoute.responses,
    404: {
      ...getPublicationDraftRoute.responses[404],
      description:
        "No publication exists for the given ID, or it has no draft.",
    },
  },
});

export async function getDraftHandler(
  c: HandlerContext<typeof getDraftRoute>
): HandlerReturnType<typeof getDraftRoute> {
  const { id } = c.req.valid("param");
  const repos = makeRepositories();
  const publication = await repos.publications.findById(id);
  return respondWithDraft(c, repos, publication ?? null);
}
