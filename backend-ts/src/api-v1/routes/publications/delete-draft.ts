import { DoiLockTimeoutError } from "#src/lib/publication-doi-lock.js";
import { isLockConflictError } from "#src/lib/utils/db-errors.js";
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
import { deleteDraft } from "./helpers/delete-draft.js";

export const deleteDraftRoute = createAuthedRoute({
  method: "delete",
  path: "/id/{id}/draft",
  stability: "stable",
  tags: ["publications"],
  summary: "Delete a publication's draft",
  description:
    "Permanently deletes the publication's draft and deletes its DOI at " +
    "DataCite. If no version was ever published, the whole publication is " +
    "deleted the same way. Published versions are never affected.",
  request: {
    params: z.object({ id: ulidSchema({ fieldName: "id" }) }),
  },
  responses: {
    204: { description: "The draft was deleted." },
    403: {
      description:
        "The authenticated user does not have edit permission on this " +
        "publication.",
      content: errorContent("auth"),
    },
    404: {
      description:
        "No publication exists for the given ID, or it has no draft.",
      content: errorContent("publication", "draft"),
    },
    409: {
      description:
        "An operation for this publication is in progress; retry later.",
      content: errorContent("doi", "draft"),
    },
  },
});

export async function deleteDraftHandler(
  c: HandlerContext<typeof deleteDraftRoute>
): HandlerReturnType<typeof deleteDraftRoute> {
  const user = c.var.user;
  const id = c.req.valid("param").id;
  const repos = makeRepositories();
  const publication = await repos.publications.findById(id);
  if (!publication) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }

  if (
    !(await repos.publications.canEdit(
      user.id,
      publication.id,
      publication.ownerId
    ))
  ) {
    return c.json(
      applicationError({ auth: { message: "Permission denied" } }),
      403
    );
  }

  try {
    const deleted = await deleteDraft({
      repos,
      publicationId: publication.id,
    });
    if (!deleted) {
      return c.json(
        applicationError({ draft: { message: "No draft found" } }),
        404
      );
    }
  } catch (e) {
    if (isLockConflictError(e)) {
      return c.json(
        applicationError({
          draft: {
            message:
              "Another change to this draft is taking too long; try again",
          },
        }),
        409
      );
    }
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
  return noContentResponse(c);
}
