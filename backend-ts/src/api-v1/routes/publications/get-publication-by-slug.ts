import { type AppEnv } from "#src/types/hono.js";
import { makeRepositories } from "#v1/db-repositories/index.js";
import { createV1Route } from "#v1/lib/create-v1-route.js";
import {
  applicationError,
  errorContent,
} from "#v1/lib/route-responses/error-content.js";
import { mediaType } from "@hapi/accept";
import { type RouteHandler, z } from "@hono/zod-openapi";
import { buildGetPublicationResponse } from "./helpers/build-get-publication-response.js";
import {
  agentMarkdownCacheControl,
  publicationToAgentMarkdown,
} from "./helpers/publication-to-agent-markdown.js";
import { readableVersionNumber } from "./helpers/readable-version-number.js";
import { GetPublicationResponseSchema } from "./route-responses/publication.js";

/** Any case, since lookups ignore it; looser than `SlugSchema` so v0 slugs resolve. */
const SLUG_WITH_FORMAT = /^[A-Za-z0-9-]+(\.(md|json))?$/;

export const getPublicationBySlugRoute = createV1Route({
  method: "get",
  path: "/p/{slug}",
  stability: "stable",
  tags: ["publications"],
  summary: "Get a publication by slug",
  description:
    "Returns the latest published version of a publication, identified " +
    "by slug. A deleted publication that once had a DOI-bearing " +
    "version still resolves here, always to that last published " +
    "version, so the DOI keeps working. Responds with JSON by default; " +
    "append `.md` to `slug` (e.g. `foo-bar.md`) or send `Accept: " +
    "text/markdown` for a clean Markdown rendering intended for AI " +
    "agents/crawlers. An explicit `.md`/`.json` suffix always wins over " +
    "the `Accept` header; any other suffix fails validation.",
  request: {
    params: z.object({
      slug: z
        .string()
        .regex(SLUG_WITH_FORMAT, {
          error:
            "Slug can only contain letters, numbers, and hyphens, " +
            "optionally followed by .md or .json",
        })
        .openapi({
          param: { name: "slug", in: "path" },
          description:
            "The publication's slug, optionally suffixed with " +
            "`.md` or `.json` to force that response format.",
          example: "how-cells-divide",
        }),
    }),
  },
  responses: {
    200: {
      description: "The publication's latest published version.",
      content: {
        "application/json": {
          schema: GetPublicationResponseSchema,
        },
        "text/markdown": { schema: z.string() },
      },
    },
    403: {
      description:
        "The publication's latest version is a draft and the " +
        "authenticated user does not have permission to view it.",
      content: errorContent("auth"),
    },
    404: {
      description: "No publication exists for the given slug.",
      content: errorContent("publication", "version"),
    },
  },
});

export const getPublicationBySlugHandler: RouteHandler<
  typeof getPublicationBySlugRoute,
  AppEnv
> = async (c) => {
  const user = c.var.user;
  const repos = makeRepositories();

  const slugWithExt = c.req.valid("param").slug;

  const [slug, ext] = slugWithExt.split(".");

  const pubRow = await repos.publications.findBySlug(slug!);

  if (!pubRow) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }

  const publicationId = pubRow.id;
  const ownerId = pubRow.ownerId;

  const versionNumber = readableVersionNumber(
    pubRow,
    pubRow.latestVersionNumber
  );
  if (versionNumber == null) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }
  const versionRow = await repos.versions.findByVersionNumberOfPublication(
    pubRow.id,
    versionNumber
  );
  if (!versionRow) {
    return c.json(
      applicationError({ version: { message: "Version not found" } }),
      404
    );
  }
  // A never-published publication still points at its discarded first draft.
  if (versionRow.state === "DELETED") c.header("Cache-Control", "no-store");
  if (versionRow.state === "DRAFT")
    c.header("Cache-Control", "private, no-cache");

  if (
    (pubRow["state"] === "DRAFT" || versionRow.state === "DRAFT") &&
    !(await repos.publications.canViewDraft(
      user?.id ?? null,
      publicationId,
      ownerId
    ))
  ) {
    return c.json(
      applicationError({ auth: { message: "Permission denied" } }),
      403
    );
  }

  // Only include the Vary header if the extension is not specified, to indicate
  // that the response may vary based on the Accept header.
  const varyHeader: object | { Vary: string } = !ext ? { Vary: "Accept" } : {};

  const wantsMarkdown = ext
    ? ext === "md"
    : mediaType(c.req.header("Accept"), [
        "application/json",
        "text/markdown",
      ]) === "text/markdown";
  if (wantsMarkdown) {
    const publication = await buildGetPublicationResponse(pubRow, versionRow);
    return c.text(await publicationToAgentMarkdown(publication), 200, {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": agentMarkdownCacheControl(publication),
      ...varyHeader,
    });
  }

  const [publication, canEdit] = await Promise.all([
    buildGetPublicationResponse(pubRow, versionRow),
    user
      ? repos.publications.canEdit(user.id, publicationId, ownerId)
      : undefined,
  ]);
  // `canEdit` depends on the caller's session.
  return c.json({ publication, canEdit }, 200, {
    Vary: ext ? "Cookie, Authorization" : "Accept, Cookie, Authorization",
  });
};
