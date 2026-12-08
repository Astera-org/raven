import { PaginationQueryRequestSchema } from "#v1/lib/route-requests/pagination.js";
import { SidecarTypeSchema } from "#v1/routes/publications/schemas/sidecar.js";
import { type z } from "@hono/zod-openapi";

export const GetSidecarListQuerySchema = PaginationQueryRequestSchema.extend({
  type: SidecarTypeSchema.optional().openapi({
    description: "Only list sidecars of this exact type.",
    example: "org.thestacks.review/v1",
  }),
});
export type GetSidecarListQuery = z.infer<typeof GetSidecarListQuerySchema>;
