import { paginatedResponse } from "#v1/lib/route-responses/pagination.js";
import { z } from "@hono/zod-openapi";

export const SidecarSummarySchema = z
  .object({
    id: z.string(),
    type: z.string(),
    versionNumber: z.int().openapi({
      description: "The published version the sidecar is attached to.",
    }),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi("SidecarSummary");
export type SidecarSummary = z.infer<typeof SidecarSummarySchema>;

export const SidecarSchema = SidecarSummarySchema.extend({
  data: z.unknown().openapi({ description: "Any JSON value except `null`." }),
}).openapi("Sidecar");
export type Sidecar = z.infer<typeof SidecarSchema>;

export const SidecarListResponseSchema =
  paginatedResponse(SidecarSummarySchema);
