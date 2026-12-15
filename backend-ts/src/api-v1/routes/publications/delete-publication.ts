import { setDoisFindable } from "#src/lib/datacite/client.js";
import { logger } from "#src/lib/logger.js";
import { DoiLockTimeoutError } from "#src/lib/publication-doi-lock.js";
import { makeRepositories } from "#v1/db-repositories/index.js";
import { createAuthedRoute } from "#v1/lib/create-authed-route.js";
import {
  applicationError,
  errorContent,
} from "#v1/lib/route-responses/error-content.js";
import { noContentResponse } from "#v1/lib/route-responses/no-content.js";
import { ulidSchema } from "#v1/lib/schemas/ulid-schema.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { z } from "@hono/zod-openapi";
import { deleteUnpublishedPublication } from "./helpers/delete-unpublished-publication.js";

export const deletePublicationRoute = createAuthedRoute({
  method: "delete",
  path: "/id/{id}",
  tags: ["publications"],
  summary: "Delete a publication",
  description:
    "Deletes a publication. One that was never published is removed " +
    "permanently, along with its versions and slug, and its draft DOIs are " +
    "deleted at DataCite. One that was published is marked as deleted: its " +
    "DOIs move from findable to registered, and if it has a DOI its last " +
    "published version stays reachable so the DOI keeps resolving. " +
    "Publishing a new version makes it findable again.",
  request: {
    params: z.object({ id: ulidSchema({ fieldName: "id" }) }),
  },
  responses: {
    204: { description: "The publication was deleted." },
    403: {
      description:
        "The authenticated user does not have edit permission on this " +
        "publication.",
      content: errorContent("auth"),
    },
    404: {
      description: "No publication exists for the given ID.",
      content: errorContent("publication"),
    },
    409: {
      description:
        "A DOI operation for this publication is in progress; retry later.",
      content: errorContent("doi"),
    },
  },
});

export async function deletePublicationHandler(
  c: HandlerContext<typeof deletePublicationRoute>
): HandlerReturnType<typeof deletePublicationRoute> {
  const id = c.req.valid("param").id;
  const user = c.var.user;
  const repos = makeRepositories();

  const pub = await repos.publications.findById(id);
  if (!pub)
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );

  if (!(await repos.publications.canEdit(user.id, pub.id, pub.ownerId)))
    return c.json(
      applicationError({ auth: { message: "Permission denied" } }),
      403
    );

  if (pub.state === "DELETED") return noContentResponse(c);

  try {
    const outcome = await deleteUnpublishedPublication({
      repos,
      publicationId: pub.id,
    });
    if (outcome !== "published") return noContentResponse(c);
  } catch (e) {
    if (!(e instanceof DoiLockTimeoutError)) throw e;
    return c.json(
      applicationError({
        doi: {
          message:
            "A DOI operation for this publication is already in progress",
        },
      }),
      409
    );
  }

  await repos.publications.updateState(pub.id, "DELETED");
  const publishedDois = [
    ...(pub.doi ? [pub.doi] : []),
    ...(await repos.versions.listDois(pub.id, { state: "PUBLISHED" })),
  ];
  if (
    publishedDois.length > 0 &&
    !(await setDoisFindable(publishedDois, false))
  ) {
    logger.error(
      { publicationId: pub.id, dois: publishedDois },
      "Failed to hide DOIs for a deleted publication"
    );
  }
  return noContentResponse(c);
}
