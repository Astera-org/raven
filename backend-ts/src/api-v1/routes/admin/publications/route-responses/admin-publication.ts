import { DoiMetadataSchema, PUBLICATION_STATES } from "#src/db/schema.js";
import {
  ContributorWithUsernameResponseSchema,
  PublicationResponseSchema,
} from "#v1/routes/publications/route-responses/publication.js";
import { SocialPreviewResponseSchema } from "#v1/routes/publications/route-responses/social-preview.js";
import { z } from "@hono/zod-openapi";

const AdminPublicationOwnerResponseSchema = z.object({
  id: z.string(),
  username: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  avatar: z.string().nullable(),
});

const AdminVersionListItemResponseSchema = z.object({
  id: z.string(),
  versionNumber: z.number(),
  versionDesc: z.string().nullable(),
  doi: z.string().nullable(),
  state: z.enum(PUBLICATION_STATES),
  createdAt: z.string(),
});

// Unlike the public response, `state` is typed as the enum, `contributors`
// include usernames, `versions` includes the current draft with each entry's
// state, `commentsCount` counts comments in every state, `doiMetadata` is the
// DataCite metadata stored for the publication's DOIs, `socialPreview` is its
// social preview settings, `importDocumentFormat` is the format of the
// document this version was imported from, `versionCreatedAt`/`versionUpdatedAt`
// are this version's own timestamps, and `owner` is the publication's owner.
export const AdminPublicationResponseSchema = PublicationResponseSchema.extend({
  state: z.enum(PUBLICATION_STATES),
  contributors: z.array(ContributorWithUsernameResponseSchema),
  versions: z.array(AdminVersionListItemResponseSchema),
  commentsCount: z.number(),
  doiMetadata: DoiMetadataSchema,
  socialPreview: SocialPreviewResponseSchema.omit({ links: true }),
  importDocumentFormat: z
    .string()
    .nullable()
    .openapi({
      description:
        "The format of the document this version was imported from, such as " +
        "`gdoc` or `mystmd`; null when it was not imported.",
    }),
  versionCreatedAt: z.string().openapi({
    description:
      "When this version was created. Publishing a version resets it to the " +
      "publish time.",
  }),
  versionUpdatedAt: z.string().openapi({
    description: "When this version was last modified.",
  }),
  owner: AdminPublicationOwnerResponseSchema.nullable().openapi({
    description:
      "The publication's owner; null when it has none or the owner's " +
      "account was deleted.",
  }),
});
