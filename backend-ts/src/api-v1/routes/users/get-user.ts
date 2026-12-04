import { type AppEnv } from "#src/types/hono.js";
import { makeRepositories } from "#v1/db-repositories/index.js";
import { createV1Route } from "#v1/lib/create-v1-route.js";
import {
  applicationError,
  errorContent,
} from "#v1/lib/route-responses/error-content.js";
import { PublicUserResponseSchema } from "#v1/lib/route-responses/user.js";
import { ulidSchema } from "#v1/lib/schemas/ulid-schema.js";
import { type RouteHandler, z } from "@hono/zod-openapi";

export const getUserRoute = createV1Route({
  method: "get",
  path: "/{id}",
  stability: "stable",
  tags: ["users"],
  summary: "Get a user",
  description:
    "A user's public profile. Only ACTIVE and SITE_ADMIN users are found; " +
    "a user in any other state, such as MODERATED or DELETED, is a 404.",
  request: {
    params: z.object({ id: ulidSchema({ fieldName: "id" }) }),
  },
  responses: {
    200: {
      description: "The user.",
      content: {
        "application/json": { schema: PublicUserResponseSchema },
      },
    },
    404: {
      description: "No ACTIVE or SITE_ADMIN user exists for the given ID.",
      content: errorContent("user"),
    },
  },
});

export const getUserHandler: RouteHandler<typeof getUserRoute, AppEnv> = async (
  c
) => {
  const { id } = c.req.valid("param");
  const user = await makeRepositories().users.findPublicProfileById(id);
  if (!user) {
    return c.json(
      applicationError({ user: { message: "User not found" } }),
      404
    );
  }

  return c.json(user, 200);
};
