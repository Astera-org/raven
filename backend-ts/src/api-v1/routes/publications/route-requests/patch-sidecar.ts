import {
  SidecarDataSchema,
  SidecarTypeSchema,
} from "#v1/routes/publications/schemas/sidecar.js";
import { z } from "@hono/zod-openapi";

export const PatchSidecarBodySchema = z.object({
  type: SidecarTypeSchema.optional(),
  data: SidecarDataSchema.optional().openapi({
    description:
      "Replaces the stored data whole; it is never merged. Any JSON value " +
      "except `null`.",
  }),
});
