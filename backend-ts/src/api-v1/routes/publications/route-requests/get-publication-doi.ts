import { z } from "@hono/zod-openapi";

const PUBLICATION_DOI_EXPANSIONS = ["eligibility", "datacite"] as const;

export const PublicationIdOrSlugParamSchema = z.object({
  idOrSlug: z.string().openapi({
    param: { name: "idOrSlug", in: "path" },
    description:
      "The publication's id, or its slug. An id match wins over a slug match.",
    example: "01KX2C5W4Q8T3VZ9M6N7P1R0BD",
  }),
});

// Hono's query validator passes a repeated parameter as an array and a single
// one as a string.
function splitCommaSeparated(value: string | string[]): string[] {
  return (Array.isArray(value) ? value : [value])
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter((v) => v !== "");
}

export const GetPublicationDoiQuerySchema = z.object({
  expand: z
    .union([z.string(), z.array(z.string())])
    .transform(splitCommaSeparated)
    .pipe(z.array(z.enum(PUBLICATION_DOI_EXPANSIONS)))
    .optional()
    .openapi({
      description:
        "Related data to include, comma-separated or repeated: " +
        "`eligibility` adds `eligibility`, `datacite` adds `datacite`.",
      example: "eligibility,datacite",
    }),
});
