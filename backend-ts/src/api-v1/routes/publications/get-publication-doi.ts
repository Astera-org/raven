import { ConfigError, getConfig } from "#src/config.js";
import {
  dataciteRawGet,
  getConfiguredDataCitePrefix,
  hasDataCiteCredentials,
} from "#src/lib/datacite/client.js";
import { DataciteRequestError } from "#src/lib/errors/datacite-request-error.js";
import { logger } from "#src/lib/logger.js";
import { canonicalDoiUrl } from "#src/lib/reference-url.js";
import { makeRepositories } from "#v1/db-repositories/index.js";
import { apiOrigin } from "#v1/lib/api-origin.js";
import { ARCADIA_SCIENCE_NAME } from "#v1/lib/constants.js";
import { createAuthedRoute } from "#v1/lib/create-authed-route.js";
import {
  applicationError,
  errorContent,
} from "#v1/lib/route-responses/error-content.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { type z } from "@hono/zod-openapi";
import {
  GetPublicationDoiQuerySchema,
  PublicationIdOrSlugParamSchema,
} from "./route-requests/get-publication-doi.js";
import { PublicationDoiResponseSchema } from "./route-responses/doi.js";

type PublicationDoiResponse = z.output<typeof PublicationDoiResponseSchema>;

export const getPublicationDoiRoute = createAuthedRoute({
  method: "get",
  path: "/{idOrSlug}/doi",
  tags: ["publications"],
  summary: "Get a publication's DOI",
  description:
    "Returns the publication's DOI, or null if it has none yet. DataCite is " +
    "only queried when `expand` includes `datacite`. Removed publications " +
    "are not found.",
  request: {
    params: PublicationIdOrSlugParamSchema,
    query: GetPublicationDoiQuerySchema,
  },
  responses: {
    200: {
      description: "The publication's DOI, with any expanded data.",
      content: {
        "application/json": { schema: PublicationDoiResponseSchema },
      },
    },
    403: {
      description:
        "The authenticated user does not have edit permission on this " +
        "publication.",
      content: errorContent("auth"),
    },
    404: {
      description: "No publication exists for the given id or slug.",
      content: errorContent("publication"),
    },
    502: {
      description:
        "`expand` includes `datacite`, and DataCite couldn't be queried (no " +
        "response, an error status such as a rate limit, or an unreadable " +
        "body).",
      content: errorContent("datacite"),
    },
    503: {
      description:
        "`expand` includes `datacite`, and this production server has no " +
        "DataCite credentials configured.",
      content: errorContent("datacite"),
    },
  },
});

export async function getPublicationDoiHandler(
  c: HandlerContext<typeof getPublicationDoiRoute>
): HandlerReturnType<typeof getPublicationDoiRoute> {
  const { idOrSlug } = c.req.valid("param");
  const expand = new Set(c.req.valid("query").expand);
  const repos = makeRepositories();
  const publication = await repos.publications.findByIdOrSlug(idOrSlug, {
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

  const cfg = getConfig();

  let eligibility: PublicationDoiResponse["eligibility"];
  if (expand.has("eligibility")) {
    const potentialOrgs = await repos.orgs.listPotentialOrgsForPublication(
      publication.id,
      publication.ownerId
    );
    // Publishing skips minting without DataCite credentials and a prefix, so
    // minting needs all three, checked in the same order as the mint path.
    const prefix = hasDataCiteCredentials(cfg)
      ? getConfiguredDataCitePrefix(cfg.DATACITE_PREFIX)
      : null;
    const minting =
      prefix !== null && potentialOrgs.some((o) => o.doiMintingEnabled);
    eligibility = {
      minting,
      selfMinting: potentialOrgs.some((o) => o.name === ARCADIA_SCIENCE_NAME),
      prefix: minting ? prefix : null,
    };
  }

  let datacite: PublicationDoiResponse["datacite"];
  if (expand.has("datacite")) {
    try {
      datacite = publication.doi ? await dataciteRawGet(publication.doi) : null;
    } catch (e) {
      // Only production throws without credentials; elsewhere `datacite` is null.
      if (e instanceof ConfigError) {
        return c.json(
          applicationError({
            datacite: {
              message: "DataCite credentials are not configured on this server",
            },
          }),
          503
        );
      }
      if (!(e instanceof DataciteRequestError)) throw e;
      logger.error(
        { err: e, publicationId: publication.id },
        "DataCite GET failed"
      );
      return c.json(
        applicationError({ datacite: { message: "Failed to query Datacite" } }),
        502
      );
    }
  }

  return c.json(
    {
      type: "publication-doi-info" as const,
      doi: publication.doi,
      url: publication.doi ? (canonicalDoiUrl(publication.doi) ?? null) : null,
      links: [
        {
          rel: "self",
          href: `${apiOrigin(cfg)}/api/v1/publications/${publication.id}/doi`,
        },
      ],
      ...(eligibility ? { eligibility } : {}),
      ...(datacite !== undefined ? { datacite } : {}),
    },
    200
  );
}
