import { AccessOptionSchema } from "#v1/lib/route-responses/access-option.js";
import { z } from "@hono/zod-openapi";

export const ImportProviderSchema = z
  .object({
    id: z.string().openapi({ example: "google" }),
    hosts: z.array(z.string()).openapi({
      description: "Hosts whose files this provider's access rules apply to.",
      example: ["docs.google.com", "drive.google.com"],
    }),
    access: z.array(AccessOptionSchema).openapi({
      description:
        "Ways to let the server read a private file, in the order we " +
        "recommend. A failed import or publish lists the ones that apply " +
        "to it in its error's `resolutions`.",
    }),
  })
  .openapi("ImportProvider", {
    description: "A service documents and media can be imported from.",
  });

export const UrlFormatAcceptsSchema = z
  .object({
    source: z.literal("url"),
    urlPatterns: z.array(z.string()).openapi({
      description:
        "URLs this format is detected from, in URLPattern syntax. Good for " +
        "checking a link as the user types; the server decides on import.",
      example: ["https://docs.google.com/document/d/:id{/*}?"],
    }),
  })
  .openapi("UrlFormatAccepts");

export const FormatAcceptsSchema = z
  .discriminatedUnion("source", [UrlFormatAcceptsSchema])
  .openapi("FormatAccepts", {
    description:
      "How a format is recognised from one kind of `source`. Clients should " +
      "ignore entries with a `source` they don't know, as more will be added.",
  });

export const ImportFormatInfoSchema = z
  .object({
    type: z.string().openapi({
      description: "The `format.type` to send to `POST /imports`.",
      example: "gdoc",
    }),
    accepts: z.array(FormatAcceptsSchema),
  })
  .openapi("ImportFormatInfo");

export const MediaSupportSchema = z
  .object({
    mediaTypes: z.array(z.string()).openapi({
      description: "MIME types of embedded media the server can copy.",
      example: ["image/png", "video/mp4"],
    }),
    extensions: z.array(z.string()).openapi({
      description: "File extensions of embedded media the server can copy.",
      example: [".png", ".mp4"],
    }),
    maxBytes: z.number().int().openapi({
      description: "The largest media file the server will copy.",
    }),
  })
  .openapi("MediaSupport", {
    description:
      "Media embedded in a document, copied when it's imported or published.",
  });

export const ImportersResponseSchema = z
  .object({
    providers: z.array(ImportProviderSchema),
    formats: z.array(ImportFormatInfoSchema),
    media: MediaSupportSchema,
  })
  .openapi("ImportersResponse");
export type ImportersResponse = z.infer<typeof ImportersResponseSchema>;
