import type { SessionMetadata } from "#src/db/schema.js";
import { getAuth } from "#src/lib/auth.js";
import { dateToIso8601 } from "#src/lib/dates.js";
import { parseSessionUserAgent } from "#src/lib/parse-session-user-agent.js";
import { getPagination } from "#src/lib/utils/get-pagination.js";
import { createAuthedRoute } from "#v1/lib/create-authed-route.js";
import { PaginationQueryRequestSchema } from "#v1/lib/route-requests/pagination.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { MySessionListResponseSchema } from "./route-responses/my-sessions-list.js";

export const getMySessionsListRoute = createAuthedRoute(
  {
    method: "get",
    path: "/me/sessions",
    tags: ["users"],
    summary: "List the current user's active sessions (elevated auth required)",
    description:
      "List the current user's active sessions, and metadata about them. " +
      "This endpoint requires elevated auth, which means the current session " +
      "must be recently activated.",
    request: { query: PaginationQueryRequestSchema },
    responses: {
      200: {
        description: "A page of the caller's sessions.",
        content: {
          "application/json": {
            schema: MySessionListResponseSchema,
          },
        },
      },
    },
  },
  { requireElevated: true }
);

export async function getMySessionsListHandler(
  c: HandlerContext<typeof getMySessionsListRoute>
): HandlerReturnType<typeof getMySessionsListRoute> {
  const sessions = (
    await getAuth().api.listSessions({
      headers: c.req.raw.headers,
    })
  ).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const { page, perPage, offset } = getPagination(c.req.valid("query"));

  return c.json(
    {
      pagination: { total: sessions.length, page, perPage },
      items: sessions.slice(offset, offset + perPage).map((s) => {
        // BetterAuth types json fields loosely; getSessionMetadata writes this.
        const metadata = s.metadata as SessionMetadata | null | undefined;
        // Sessions created before metadata recorded the variant
        const variant =
          metadata?.variant ?? parseSessionUserAgent(s.userAgent).variant;
        return {
          id: s.id,
          currentSession: s.id === c.var.session.id,
          createdAt: dateToIso8601(s.createdAt),
          expiresAt: dateToIso8601(s.expiresAt),
          updatedAt: dateToIso8601(s.updatedAt),
          ipAddress: s.ipAddress ?? null,
          metadata: metadata ? { ...metadata, variant } : null,
          variant,
        };
      }),
    },
    200
  );
}
