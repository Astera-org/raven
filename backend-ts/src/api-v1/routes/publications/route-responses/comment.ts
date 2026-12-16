import { paginatedResponse } from "#v1/lib/route-responses/pagination.js";
import { z } from "@hono/zod-openapi";

const UtcDateTimeSchema = z.iso.datetime({ precision: 3 });

/** How many levels of ancestors the comment list follows above its page. */
export const MAX_COMMENT_ANCESTOR_DEPTH = 10;

/** The public fields of a comment's author: never the username or email. */
const CommentAuthorResponseSchema = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  avatar: z.string().nullable(),
  iconColor: z.string(),
  orcid: z.string().nullable(),
});

export const PublicationCommentResponseSchema = z
  .object({
    id: z.string(),
    parentId: z
      .string()
      .nullable()
      .openapi({
        description:
          "The nearest visible ancestor, skipping hidden ones, or null when " +
          `none is found within ${MAX_COMMENT_ANCESTOR_DEPTH} levels.`,
      }),
    versionId: z.string().nullable(),
    body: z.string(),
    state: z.enum(["PUBLISHED", "WITHDRAWN"]),
    anchorText: z.string().nullable(),
    preText: z.string().nullable(),
    postText: z.string().nullable(),
    createdAt: UtcDateTimeSchema.nullable(),
    updatedAt: UtcDateTimeSchema.nullable().openapi({
      description: "When the comment was last edited, or null if never.",
    }),
    author: CommentAuthorResponseSchema.nullable().openapi({
      description:
        "Null, with `body` redacted, when the comment is withdrawn or its " +
        "author is moderated or deleted.",
    }),
    canEdit: z.boolean().optional().openapi({
      description:
        "Whether the caller may edit the comment. Only included if there is a session.",
    }),
    canWithdraw: z.boolean().optional().openapi({
      description:
        "Whether the caller may withdraw the comment. Only included if there is a session.",
    }),
  })
  .openapi("PublicationComment");
export type PublicationCommentResponse = z.infer<
  typeof PublicationCommentResponseSchema
>;

export const PublicationCommentListResponseSchema = paginatedResponse(
  PublicationCommentResponseSchema
);
export type PublicationCommentListResponse = z.infer<
  typeof PublicationCommentListResponseSchema
>;
