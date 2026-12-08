import {
  SidecarDataSchema,
  SidecarTypeSchema,
} from "#v1/routes/publications/schemas/sidecar.js";
import { z } from "@hono/zod-openapi";

export const PostVersionSidecarBodySchema = z.object({
  type: SidecarTypeSchema,
  data: SidecarDataSchema,
});
