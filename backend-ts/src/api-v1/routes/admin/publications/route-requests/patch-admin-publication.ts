import { DoiMetadataSchema } from "#src/db/schema.js";
import { PutPreviewImageBodySchema } from "#v1/routes/publications/route-requests/put-preview-image.js";
import { z } from "@hono/zod-openapi";

export const AdminUpdatePublicationBodySchema = z
  .object({
    doiMetadata: DoiMetadataSchema.optional(),
    socialPreview: PutPreviewImageBodySchema.optional().openapi({
      description:
        "Replaces the publication's social preview settings, like " +
        "`PUT /publications/{idOrSlug}/preview-image`: fields left out are " +
        "cleared.",
    }),
  })
  .openapi("AdminUpdatePublicationBody");
