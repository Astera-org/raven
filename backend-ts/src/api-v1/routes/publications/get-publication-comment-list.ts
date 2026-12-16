import { getPagination } from "#src/lib/utils/get-pagination.js";
import { type AppEnv } from "#src/types/hono.js";
import { makeRepositories } from "#v1/db-repositories/index.js";
import { createV1Route } from "#v1/lib/create-v1-route.js";
import { PaginationQueryRequestSchema } from "#v1/lib/route-requests/pagination.js";
import {
  applicationError,
  errorContent,
} from "#v1/lib/route-responses/error-content.js";
import { type RouteHandler, z } from "@hono/zod-openapi";
import { readableVersionNumber } from "./helpers/readable-version-number.js";
import { PublicationCommentListResponseSchema } from "./route-responses/comment.js";

const CommentsIdOrSlugParamSchema = z.object({
  idOrSlug: z.string().openapi({
    param: { name: "idOrSlug", in: "path" },
    description:
      "The publication's ID or its slug. An ID is matched in any case and " +
      "with hyphens, as a ULID; a match on the normalized ID wins over an " +
      "exact slug match.",
    example: "01KX2C5W4Q8T3VZ9M6N7P1R0BD",
  }),
});

export const getPublicationCommentListRoute = createV1Route({
  method: "get",
  path: "/{idOrSlug}/comments",
  tags: ["publications"],
  summary: "List a publication's comments",
  description:
    "Return a paginated list of the publication's comments with the same access rules as `GET .../p/{slug}`.",
  request: {
    params: CommentsIdOrSlugParamSchema,
    query: PaginationQueryRequestSchema,
  },
  responses: {
    200: {
      description:
        "A page of the publication's comments, newest first, followed by the " +
        "ancestors of replies on the page that are not on it, so a page can " +
        "hold more than `perPage` items. `pagination.total` counts only the " +
        "paginated comments.",
      content: {
        "application/json": { schema: PublicationCommentListResponseSchema },
      },
    },
    403: {
      description:
        "The publication's latest version is a draft and the caller does " +
        "not have permission to view it.",
      content: errorContent("auth"),
    },
    404: {
      description:
        "No publication exists for the given ID or slug, or it was deleted " +
        "without ever having a DOI.",
      content: errorContent("publication", "version"),
    },
  },
});

export const getPublicationCommentListHandler: RouteHandler<
  typeof getPublicationCommentListRoute,
  AppEnv
> = async (c) => {
  const repos = makeRepositories();
  const publication = await repos.publications.findByIdOrSlug(
    c.req.valid("param").idOrSlug
  );
  const versionNumber =
    publication &&
    readableVersionNumber(publication, publication.latestVersionNumber);
  if (!publication || versionNumber == null) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }

  const version = await repos.versions.findByVersionNumberOfPublication(
    publication.id,
    versionNumber
  );
  if (!version) {
    return c.json(
      applicationError({ version: { message: "Version not found" } }),
      404
    );
  }

  const isDraft = publication.state === "DRAFT" || version.state === "DRAFT";
  const canViewDrafts = await repos.publications.canViewDraft(
    c.var.user?.id ?? null,
    publication.id,
    publication.ownerId
  );
  // A never-published publication still points at its discarded first draft.
  if (version.state === "DELETED") c.header("Cache-Control", "no-store");
  // A signed-in caller sees their permissions; a draft viewer, more comments.
  else if (isDraft || c.var.user)
    c.header("Cache-Control", "private, no-cache");
  if (isDraft && !canViewDrafts) {
    return c.json(
      applicationError({ auth: { message: "Permission denied" } }),
      403
    );
  }

  // Only the DOI's content outlives deletion, not the discussion.
  if (publication.state === "DELETED") {
    const { page, perPage } = getPagination(c.req.valid("query"));
    return c.json({ pagination: { total: 0, page, perPage }, items: [] }, 200, {
      Vary: "Cookie, Authorization",
    });
  }

  return c.json(
    await repos.publications.listVisibleComments(
      publication.id,
      c.req.valid("query"),
      { includeUnpublishedVersions: canViewDrafts, callerId: c.var.user?.id }
    ),
    200,
    // Which comments are listed depends on the caller's session.
    { Vary: "Cookie, Authorization" }
  );
};
