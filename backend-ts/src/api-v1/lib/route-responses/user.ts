import { z } from "@hono/zod-openapi";

export type NonOwnerUserResponse = {
  id: string;
  username: string;
  email?: string | null;
  firstName: string;
  lastName: string;
  avatar?: string | null;
  profile?: string | null;
  orcid?: string | null;
  iconColor: string;

  // Never really used
  name?: string | null;
  displayUsername?: string | null;

  // Denied fields to non-owners:
  password?: never;
  emailVerified?: never;
  createdAt?: never;
  updatedAt?: never;
  image?: never;
  idInt?: never;
  approved?: never;
  state?: never;
  loginAt?: never;
};

/**
 * Left unregistered: extending a registered strict schema would emit an
 * `allOf` whose `additionalProperties: false` rejects the added fields.
 */
const publicUserFields = z
  .object({
    id: z.string(),
    username: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    avatar: z.string().nullable().optional(),
    profile: z.string().nullable().optional(),
    orcid: z.string().nullable().optional(),
    iconColor: z.string(),
  })
  .strict();

/** A profile anyone may read, so never the email. */
export const PublicUserResponseSchema = publicUserFields.openapi("PublicUser");
export type PublicUserResponse = z.infer<typeof PublicUserResponseSchema>;

export const NonOwnerUserResponseSchema = publicUserFields.extend({
  email: z.email().nullable().optional().openapi({
    deprecated: true,
    description: "Never returned. Emails are not exposed to other users.",
  }),
});
