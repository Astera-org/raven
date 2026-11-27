import {
  CliSessionMetadataSchema,
  WebSessionMetadataSchema,
} from "#src/db/schema.js";
import { paginatedResponse } from "#v1/lib/route-responses/pagination.js";
import { z } from "@hono/zod-openapi";

export const MyWebSessionMetadataResponseSchema =
  WebSessionMetadataSchema.openapi("MyWebSessionMetadata");

export const MyCliSessionMetadataResponseSchema =
  CliSessionMetadataSchema.openapi("MyCliSessionMetadata", {
    description:
      "Parsed from the CLI's User-Agent; only `variant` and the location are set for a format the server doesn't recognize.",
  });

export const MySessionMetadataResponseSchema = z
  .discriminatedUnion("variant", [
    MyWebSessionMetadataResponseSchema,
    MyCliSessionMetadataResponseSchema,
  ])
  .openapi("MySessionMetadata");

export const MySessionListItemResponseSchema = z.object({
  id: z.string(),
  currentSession: z.boolean(),
  createdAt: z.string(),
  expiresAt: z.string(),
  updatedAt: z.string(),
  ipAddress: z.string().nullable(),
  metadata: MySessionMetadataResponseSchema.nullable(),
  variant: z.enum(["web", "cli"]),
});

export const MySessionListResponseSchema = paginatedResponse(
  MySessionListItemResponseSchema
);

export type MySessionsResponse = z.infer<typeof MySessionListResponseSchema>;
