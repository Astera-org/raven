import { type AppEnv } from "#src/types/hono.js";
import { makeRepositories } from "#v1/db-repositories/index.js";
import { createV1Route } from "#v1/lib/create-v1-route.js";
import { type RouteHandler } from "@hono/zod-openapi";
import { GetUsersQuerySchema } from "./route-requests/get-users.js";
import { UserListResponseSchema } from "./route-responses/user-list.js";

export const getUsersRoute = createV1Route({
  method: "get",
  path: "/",
  stability: "stable",
  tags: ["users"],
  summary: "List or search users",
  description:
    "Without `q`: a paginated list of all active users, newest first. " +
    "With `q`: up to 20 users ranked by relevance to the query (username, " +
    "ORCID, or name); `page`/`perPage` are ignored in this mode. A signed-in " +
    "caller may also search by email or the start of one; for anyone else, " +
    "an email query matches no one. " +
    "Combines v0's `GET /users/` and `GET /users/search`.",
  request: {
    query: GetUsersQuerySchema,
  },
  responses: {
    200: {
      description: "Users matching `q`, or the full paginated list.",
      content: {
        "application/json": {
          schema: UserListResponseSchema,
        },
      },
    },
  },
});

export const getUsersHandler: RouteHandler<
  typeof getUsersRoute,
  AppEnv
> = async (c) => {
  const repos = makeRepositories();
  const query = c.req.valid("query");
  const q = query.q?.trim();
  const page = query.page;
  const perPage = query.perPage;

  if (q) {
    const items = await repos.users.search(q, {
      page,
      perPage,
      // Email lookups are for signed-in callers only; see `allowEmailLookup`.
      allowEmailLookup: c.get("user") != null,
    });
    return c.json(
      {
        items,
        pagination: { total: items.length, page: 1, perPage: items.length },
      },
      200
    );
  }

  const result = await repos.users.list(query);
  return c.json(result, 200);
};
