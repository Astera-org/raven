import { createAuthedRoute } from "#v1/lib/create-authed-route.js";
import {
  applicationError,
  errorContent,
} from "#v1/lib/route-responses/error-content.js";
import { noContentResponse } from "#v1/lib/route-responses/no-content.js";
import { ulidSchema } from "#v1/lib/schemas/ulid-schema.js";

import { getAuth } from "#src/lib/auth.js";
import {
  type HandlerContext,
  type HandlerReturnType,
} from "#v1/types/handler.js";
import { z } from "@hono/zod-openapi";

export const deleteMySessionRoute = createAuthedRoute(
  {
    method: "delete",
    path: "/me/sessions/{id}",
    tags: ["users"],
    summary: "Revoke an authentication session",
    request: {
      params: z.object({ id: ulidSchema({ fieldName: "sessionId" }) }),
    },
    responses: {
      204: { description: "The session was revoked." },
      404: {
        description: "No session exists for the given id.",
        content: errorContent("session"),
      },
    },
  },
  { requireElevated: true }
);

export async function deleteMySessionHandler(
  c: HandlerContext<typeof deleteMySessionRoute>
): HandlerReturnType<typeof deleteMySessionRoute> {
  const auth = getAuth();
  const { id } = c.req.valid("param");

  const sessions = await auth.api.listSessions({
    headers: c.req.raw.headers,
  });

  const session = sessions.find((s) => s.id === id);

  if (!session) {
    return c.json(
      applicationError({ session: { message: "Session does not exist" } }),
      404
    );
  }

  await auth.api.revokeSession({
    body: { token: session.token },
    headers: c.req.raw.headers,
  });

  return noContentResponse(c);
}
