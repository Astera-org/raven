import { getConfig } from "#src/config.js";
import { type Publication } from "#src/db/schema.js";
import { isMystContent } from "#src/lib/importers/document-formats.js";
import { serializeMyst } from "#src/lib/myst/serialize-myst.js";
import { licenseToSpdx } from "#src/lib/utils/licenses.js";
import { type AuthEnv } from "#src/types/hono.js";
import {
  makeRepositories,
  type Repositories,
} from "#v1/db-repositories/index.js";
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
import { type Context } from "hono";
import { draftEtag } from "./helpers/draft-etag.js";
import { draftLinks } from "./helpers/draft-links.js";
import { getDraftResponseAndReadiness } from "./helpers/get-readiness.js";
import {
  isMystPreference,
  MYST_MEDIA_TYPE,
  negotiateDraftFormat,
} from "./helpers/negotiate-draft-format.js";
import { negotiateMdast } from "./helpers/negotiate-mdast.js";
import { prepareMdastResponse } from "./helpers/prepare-mdast-response.js";
import { GetDraftResponseSchema } from "./route-responses/draft.js";
import {
  MDAST_ACCEPT_DESCRIPTION,
  mdastContent,
  mdastResponses,
} from "./route-responses/mdast.js";

/**
 * What the draft serves besides the AST, with MyST; plain `text/markdown` is
 * refused.
 */
const DRAFT_TYPES = ["application/json", "application/*", "*/*"];

const DraftIdOrSlugParamSchema = z.object({
  idOrSlug: z.string().openapi({
    param: { name: "idOrSlug", in: "path" },
    description:
      "The publication's ID or its slug. An ID is matched in any case and " +
      "with hyphens, as a ULID; a match on the normalized ID wins over an " +
      "exact slug match.",
    example: "01KX2C5W4Q8T3VZ9M6N7P1R0BD",
  }),
});

export const getPublicationDraftRoute = createAuthedRoute({
  method: "get",
  path: "/{idOrSlug}/draft",
  stability: "stable",
  tags: ["publications"],
  summary: "Get a publication's draft",
  description:
    "Viewable by a contributor, a site admin, or (once the publication has " +
    "at least one org attached) any member of one of those orgs — broader " +
    "than the edit permission `PATCH .../id/{id}/draft` requires. With " +
    "`Accept: text/markdown; variant=myst`, the draft comes back as a MyST " +
    "document built from its current fields (`title`, `subtitle`, " +
    "`abstract`, `license` as an SPDX ID, `keywords` from the tags, `doi`, " +
    "then the body), which `PUT .../id/{id}/draft/content` accepts back " +
    "unchanged. JSON stays the default; plain `text/markdown` isn't offered. " +
    MDAST_ACCEPT_DESCRIPTION +
    " The draft's AST carries `messages` and is private. A publication " +
    "whose slug is `id` or `p` (allowed for slugs from before v1) must be " +
    "looked up by its ULID here, because the literal `.../id/...` and " +
    "`.../p/...` routes take precedence.",
  request: {
    params: DraftIdOrSlugParamSchema,
  },
  responses: {
    200: {
      description:
        "The draft. `validationErrors` reports publish-readiness even " +
        "though this is a read — it's the same non-blocking echo `PATCH " +
        ".../id/{id}/draft` returns.",
      headers: z.object({
        ETag: z.string().openapi({
          description:
            "The draft's ETag, for `If-Match` on " +
            "`PUT .../id/{id}/draft/content`.",
        }),
        Vary: z.string().openapi({
          description:
            "Includes `Accept`; `application/json` also includes `Cookie` " +
            "and `Authorization`, since `canEdit` depends on the session.",
        }),
      }),
      content: {
        "application/json": {
          schema: GetDraftResponseSchema,
        },
        [MYST_MEDIA_TYPE]: {
          schema: z.string().openapi({
            description: "The draft as a MyST document.",
          }),
        },
        ...mdastContent,
      },
    },
    304: mdastResponses[304],
    403: {
      description:
        "The authenticated user does not have view permission on this " +
        "publication's draft.",
      content: errorContent("auth"),
    },
    404: {
      description:
        "No publication exists for the given ID or slug, or it has no draft.",
      content: errorContent("publication", "draft"),
    },
    406: {
      description:
        "`Accept` asks for plain `text/markdown`, which isn't offered (use " +
        "`text/markdown; variant=myst`); or for the MyST AST of a draft " +
        "that is not MyST, with an unsupported `schema` or a malformed " +
        "parameter, or while the AST is switched off.",
      content: errorContent(),
    },
    409: {
      description:
        "MyST was requested, but the draft comes from a Google Doc, whose " +
        "body isn't standard MyST.",
      content: errorContent("draft"),
    },
    422: mdastResponses[422],
  },
});

export async function getPublicationDraftHandler(
  c: HandlerContext<typeof getPublicationDraftRoute>
): HandlerReturnType<typeof getPublicationDraftRoute> {
  const { idOrSlug } = c.req.valid("param");
  const repos = makeRepositories();
  const publication = await repos.publications.findByIdOrSlug(idOrSlug);
  return respondWithDraft(c, repos, publication);
}

/**
 * Shared by `GET .../{idOrSlug}/draft` and its deprecated alias
 * `GET .../id/{id}/draft`, which differ only in how they find the publication.
 */
export async function respondWithDraft(
  c: Context<AuthEnv>,
  repos: Repositories,
  publication: Publication | null
) {
  c.header("Cache-Control", "private, no-cache");
  if (!publication) {
    return c.json(
      applicationError({ publication: { message: "Publication not found" } }),
      404
    );
  }

  const draft = await repos.versions.findDraftForPublication(publication.id);
  if (!draft) {
    return c.json(
      applicationError({ draft: { message: "No draft found" } }),
      404
    );
  }

  if (
    !(await repos.publications.canViewDraft(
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

  const mdast = negotiateMdast(c.req.header("Accept"), {
    enabled: getConfig().MYST_MDAST_ENABLED,
    servesOtherwise: (preference) =>
      DRAFT_TYPES.includes(preference) || isMystPreference(preference),
  });
  if (mdast.format === "not-acceptable") {
    return c.json(applicationError({ root: { message: mdast.reason } }), 406);
  }
  if (mdast.format === "mdast") {
    if (!isMystContent(draft.importDocumentFormat)) {
      return c.json(
        applicationError({ root: { message: "The draft is not MyST" } }),
        406
      );
    }
    const response = await prepareMdastResponse({
      content: draft,
      isDraft: true,
      schema: mdast.schema,
      version: mdast.version,
      ifNoneMatch: c.req.header("If-None-Match"),
    });
    if (response.status === 422) {
      return c.json(
        applicationError({ root: { message: response.error } }),
        422
      );
    }
    if (response.status === 304) return c.body(null, 304, response.headers);
    return c.body(response.body, 200, response.headers);
  }

  const format = negotiateDraftFormat(c.req.header("Accept"));
  if (format === "not-acceptable") {
    return c.json(
      applicationError({
        root: {
          message: `Plain text/markdown isn't offered; use ${MYST_MEDIA_TYPE}`,
        },
      }),
      406
    );
  }
  if (format === "myst" && draft.importDocumentFormat === "gdoc") {
    return c.json(
      applicationError({
        draft: { message: "The draft comes from a Google Doc and isn't MyST" },
      }),
      409
    );
  }

  if (format === "myst") {
    const tags = await repos.publications.listTags(publication.id);
    const myst = serializeMyst({
      title: draft.title ?? undefined,
      subtitle: draft.subtitle ?? undefined,
      abstract: draft.abstract ?? undefined,
      license: licenseToSpdx(publication.license) ?? undefined,
      keywords: tags,
      doi: publication.doi ?? undefined,
      frontmatter: draft.frontmatter,
      body: draft.body ?? "",
    });
    return c.body(myst, 200, {
      "Content-Type": `${MYST_MEDIA_TYPE}; charset=utf-8`,
      ETag: draftEtag({ ...draft, license: publication.license, tags }),
      Vary: "Accept",
    });
  }

  const [{ publication: pub, readiness }, canEdit] = await Promise.all([
    getDraftResponseAndReadiness(publication, draft),
    repos.publications.canEdit(
      c.var.user.id,
      publication.id,
      publication.ownerId
    ),
  ]);
  const etag = draftEtag({
    ...draft,
    license: publication.license,
    tags: pub.tags,
  });
  return c.json(
    {
      publication: pub,
      validationErrors: readiness.success ? undefined : readiness.error.issues,
      links: draftLinks(publication.id),
      canEdit,
    },
    200,
    { ETag: etag, Vary: "Accept, Cookie, Authorization" }
  );
}
