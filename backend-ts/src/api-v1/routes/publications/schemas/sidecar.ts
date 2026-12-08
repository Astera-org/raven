import { EXAMPLE_ULID } from "#v1/lib/constants.js";
import { ulidSchema } from "#v1/lib/schemas/ulid-schema.js";
import { z } from "@hono/zod-openapi";

const SIDECAR_TYPE_REGEX =
  /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+(\/[a-z0-9][a-z0-9._-]*)?$/;

/** Kept under MySQL's `max_allowed_packet`. */
export const MAX_SIDECAR_DATA_BYTES = 1024 * 1024;

export const SidecarTypeSchema = z
  .string()
  .max(255, "Sidecar type must be 255 characters or less")
  .regex(
    SIDECAR_TYPE_REGEX,
    "Sidecar type must be a lowercase, dot-separated namespace, " +
      "optionally followed by `/` and a version, e.g. `org.thestacks.review/v1`"
  )
  .openapi({
    description:
      "What the sidecar holds, chosen by the client: a lowercase, " +
      "dot-separated namespace with at least two segments, optionally " +
      "followed by `/` and a version.",
    example: "org.thestacks.review/v1",
  });

/**
 * Any JSON value but `null`. `z.unknown()` accepts a missing key too, so this
 * rejects `undefined`; wrap it in `.optional()` where the field may be left out.
 */
export const SidecarDataSchema = z
  .unknown()
  .superRefine((data, ctx) => {
    if (data === undefined) {
      ctx.addIssue({ code: "custom", message: "Sidecar data is required" });
      return;
    }
    if (data === null) {
      ctx.addIssue({ code: "custom", message: "Sidecar data cannot be null" });
      return;
    }
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_SIDECAR_DATA_BYTES) {
      ctx.addIssue({
        code: "custom",
        message: `Sidecar data must be at most ${MAX_SIDECAR_DATA_BYTES} bytes serialized`,
      });
    }
  })
  .openapi({
    description: `Any JSON value except \`null\`, at most ${MAX_SIDECAR_DATA_BYTES} bytes serialized.`,
    example: { verdict: "accept" },
  });

export const PublicationIdParamSchema = ulidSchema({ fieldName: "id" }).openapi(
  {
    param: { name: "id", in: "path" },
    description: "The publication's id.",
    example: EXAMPLE_ULID,
  }
);

export const SidecarIdParamSchema = ulidSchema({
  fieldName: "sidecarId",
}).openapi({
  param: { name: "sidecarId", in: "path" },
  description: "The sidecar's id.",
  example: EXAMPLE_ULID,
});

export const VersionNumberParamSchema = z
  .string()
  .regex(/^v\d+$/, "Version must be `v` followed by its number, e.g. `v3`")
  .transform((param) => parseInt(param.slice(1), 10))
  .openapi({
    param: { name: "versionNumber", in: "path" },
    description: "The published version, as `v` followed by its number.",
    example: "v3",
  });
