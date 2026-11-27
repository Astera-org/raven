import {
  DoiAttributesSchema,
  type DoiAttributes,
} from "#src/types/datacite.js";
import { LinksSchema } from "#v1/lib/route-responses/links.js";
import { z } from "@hono/zod-openapi";

// This simplifies the TypeScript so the depth doesn't get crazy
export const GetDoiResponseSchema =
  DoiAttributesSchema.nullable() as z.ZodNullable<z.ZodType<DoiAttributes>>;

export const DoiEligibilityResponseSchema = z.object({
  minting: z.boolean(),
  selfMinting: z.boolean().optional(),
});

const DoiEligibilitySchema = z.object({
  minting: z.boolean().openapi({
    description:
      "Whether DOIs can be minted for the publication: an org it could be " +
      "associated with has DOI minting enabled, and this server has " +
      "DataCite credentials and a DataCite prefix. Reflects org and server " +
      "eligibility only, independent of draft or publication state: " +
      "`POST .../id/{id}/doi` also needs an open draft.",
  }),
  selfMinting: z.boolean().openapi({
    description:
      "Whether a DOI minted elsewhere can be recorded with " +
      "`PUT .../id/{id}/doi`. Reflects org eligibility only, independent " +
      "of draft or publication state: that request also needs a " +
      "publication that hasn't been published.",
  }),
  prefix: z
    .string()
    .nullable()
    .openapi({
      description:
        "The DataCite prefix DOIs are minted under when `minting` is true; " +
        "otherwise null.",
      example: "10.83972",
    }),
});

const DataciteAttributesSchema = z
  .looseObject({})
  .nullable()
  .openapi({
    description:
      "Present when `expand` includes `datacite`: the `data.attributes` of " +
      "DataCite's record for the DOI, passed through exactly as DataCite " +
      "returns it, so this API's field and enum conventions don't apply " +
      "inside it (see https://support.datacite.org/reference/get_dois-id). " +
      "Null when the publication has no DOI, DataCite has no record of it, " +
      "or a non-production server has no DataCite credentials. A production " +
      "server without credentials responds `503` instead.",
    example: {
      doi: "10.83972/pff0-ck46",
      state: "findable",
      titles: [{ title: "A study" }],
    },
  });

export const PublicationDoiResponseSchema = z
  .object({
    type: z.literal("publication-doi-info"),
    doi: z.string().nullable().openapi({
      description: "The publication's DOI, or null if it has none yet.",
      example: "10.83972/pff0-ck46",
    }),
    url: z.string().nullable().openapi({
      description: "The DOI's doi.org URL, or null without a DOI.",
      example: "https://doi.org/10.83972/pff0-ck46",
    }),
    links: LinksSchema,
    eligibility: DoiEligibilitySchema.optional().openapi({
      description: "Present when `expand` includes `eligibility`.",
    }),
    datacite: DataciteAttributesSchema.optional(),
  })
  .openapi("PublicationDoiInfo");

export const PostDoiResponseSchema = z.object({
  publicationId: z.string(),
  slug: z.string(),
  versionNumber: z.int(),
  doi: z.string(),
  versionDoi: z.string().nullable(),
});

export const PutDoiResponseSchema = z.object({});
