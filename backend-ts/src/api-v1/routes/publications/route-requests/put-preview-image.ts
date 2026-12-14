import { SOCIAL_PREVIEW_TYPES } from "#src/lib/social-preview/social-preview.js";
import { z } from "@hono/zod-openapi";

const MAX_LABEL_LENGTH = 100;
/** Matches the `versions.title` column. */
const MAX_TITLE_LENGTH = 255;
const MAX_BYLINE_LENGTH = 255;
const MAX_URL_LENGTH = 2048;

const optionalText = (maxLength: number, description: string) =>
  z
    .string()
    .max(maxLength, `Must be ${maxLength} characters or less`)
    .nullable()
    .optional()
    .openapi({ maxLength, description });

export const PutPreviewImageBodySchema = z.object({
  type: z
    .enum(SOCIAL_PREVIEW_TYPES)
    .nullable()
    .optional()
    .openapi({
      description:
        "The preview's layout, namespaced like a sidecar type. Omitted " +
        "or null means `org.thestacks.default/v1`, the only one so far.",
      example: "org.thestacks.default/v1",
    }),
  previewPubTypeText: optionalText(
    MAX_LABEL_LENGTH,
    "The label above the title, e.g. the publication's type. Empty string allowed."
  ),
  previewTitleText: optionalText(
    MAX_TITLE_LENGTH,
    "The title drawn on the image. Empty string is converted to null."
  ),
  previewBylineText: optionalText(
    MAX_BYLINE_LENGTH,
    "The byline below the title, e.g. the organization. Omitted or null " +
      "leaves the default to the client that draws the image, e.g. the " +
      "publication's organization. An empty string draws no byline. Too " +
      "long for one line, it's cut off with an ellipsis."
  ),
  previewFigureUrl: z
    .string()
    .max(MAX_URL_LENGTH)
    .nullable()
    .optional()
    .openapi({
      format: "uri",
      description:
        "An image to show in a card beside the title, e.g. a figure. It " +
        "must be a file we store: a media asset's URL, or a " +
        "`/api/v1/files/...` URL. Empty string is converted to null.",
    }),
});
export type PutPreviewImageBody = z.infer<typeof PutPreviewImageBodySchema>;
