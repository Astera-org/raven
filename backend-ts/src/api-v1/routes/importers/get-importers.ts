import { getConfig } from "#src/config.js";
import { ALLOWED_MEDIA_EXTENSIONS } from "#src/lib/media/allowed-media-extensions.js";
import { EXTENSION_TO_MIME } from "#src/lib/media/mime-types.js";
import { createAuthedRoute } from "#v1/lib/create-authed-route.js";
import { getGoogleAccessOptions } from "#v1/lib/get-google-access-options.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { GOOGLE_DOC_URL_PATTERN } from "@raven/importer-google-docs-markdown";
import { ImportersResponseSchema } from "./route-responses/importers-response-schema.js";

export const getImportersRoute = createAuthedRoute({
  method: "get",
  path: "/",
  tags: ["imports"],
  summary: "Get what can be imported",
  description:
    "Lists the document formats `POST /imports` accepts and how each is " +
    "recognised, the providers files can come from and how to give the " +
    "server access to a private file, and which embedded media is copied. " +
    "Lets clients explain sharing before an import fails.",
  responses: {
    200: {
      description: "What this server can import.",
      content: { "application/json": { schema: ImportersResponseSchema } },
    },
  },
});

type GetImportersRoute = typeof getImportersRoute;

export async function getImportersHandler(
  c: HandlerContext<GetImportersRoute>
): HandlerReturnType<GetImportersRoute> {
  const extensions = [...ALLOWED_MEDIA_EXTENSIONS];
  const mediaTypes = [
    ...new Set(extensions.flatMap((ext) => EXTENSION_TO_MIME[ext] ?? [])),
  ];
  return c.json(
    {
      providers: [
        {
          id: "google",
          hosts: ["docs.google.com", "drive.google.com"],
          access: await getGoogleAccessOptions({ driveMedia: false }),
        },
      ],
      formats: [
        {
          type: "gdoc",
          accepts: [
            { source: "url" as const, urlPatterns: [GOOGLE_DOC_URL_PATTERN] },
          ],
        },
      ],
      media: { mediaTypes, extensions, maxBytes: getConfig().MEDIA_MAX_BYTES },
    },
    200
  );
}
