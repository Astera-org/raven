import { LinksSchema } from "#v1/lib/route-responses/links.js";
import { z } from "@hono/zod-openapi";

export const SocialPreviewResponseSchema = z
  .object({
    type: z.string().openapi({ example: "org.thestacks.default/v1" }),
    previewPubTypeText: z.string().nullable().openapi({ example: "Resource" }),
    previewTitleText: z.string().nullable(),
    previewBylineText: z
      .string()
      .nullable()
      .openapi({ example: "Acme Research" }),
    previewFigureUrl: z.string().nullable().openapi({ format: "uri" }),
    links: LinksSchema,
  })
  .openapi("SocialPreview");
export type SocialPreviewResponse = z.infer<typeof SocialPreviewResponseSchema>;
