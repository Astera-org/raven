import { z } from "@hono/zod-openapi";

// A string rather than an enum, so adding a provider isn't a breaking change.
const AccessProviderSchema = z.string().openapi({
  description:
    "Whose sharing rules apply to the file, e.g. `google`. Matches an " +
    "`id` in `GET /importers`' `providers`.",
  example: "google",
});

export const ShareAccessOptionSchema = z
  .object({
    type: z.literal("share"),
    provider: AccessProviderSchema,
    principal: z.string().openapi({
      description: "Who to share the file with, e.g. an email address.",
      example: "importer@project.iam.gserviceaccount.com",
    }),
  })
  .openapi("ShareAccessOption", {
    description:
      "Share the file with `principal` (view access is enough). The file " +
      "can stay private to everyone else.",
  });

export const MakePublicAccessOptionSchema = z
  .object({
    type: z.literal("make-public"),
    provider: AccessProviderSchema,
  })
  .openapi("MakePublicAccessOption", {
    description:
      "Let anyone with the link view the file, e.g. Google's “Anyone with " +
      "the link can view”.",
  });

export const AccessOptionSchema = z
  .discriminatedUnion("type", [
    ShareAccessOptionSchema,
    MakePublicAccessOptionSchema,
  ])
  .openapi("AccessOption", {
    description:
      "One way to let the server read a file. Clients should ignore " +
      "options with a `type` they don't know, as more may be added.",
  });
export type AccessOption = z.infer<typeof AccessOptionSchema>;

export const ResolutionsSchema = z.array(AccessOptionSchema).openapi({
  description:
    "Ways the user can fix the error; any one of them is enough. Listed in " +
    "the order we recommend. Only options that would work on this server " +
    "are listed, e.g. `share` only when it has a working service account.",
});
