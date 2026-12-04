import type { AppEnv } from "#src/types/hono.js";
import { OpenAPIHono } from "@hono/zod-openapi";
import {
  deleteMySessionHandler,
  deleteMySessionRoute,
} from "./delete-my-session.js";
import {
  getCurrentUserHandler,
  getCurrentUserRoute,
} from "./get-current-user.js";
import {
  getMyPublicationListHandler,
  getMyPublicationListRoute,
} from "./get-my-publication-list.js";
import {
  getMySessionsListHandler,
  getMySessionsListRoute,
} from "./get-my-sessions-list.js";
import { getUserHandler, getUserRoute } from "./get-user.js";
import { getUsersHandler, getUsersRoute } from "./get-users.js";

const app = new OpenAPIHono<AppEnv>();

const usersRouter = app
  // GET /
  .openapi(getUsersRoute, getUsersHandler)
  // GET /me
  .openapi(getCurrentUserRoute, getCurrentUserHandler)
  // GET /me/publications
  .openapi(getMyPublicationListRoute, getMyPublicationListHandler)
  // GET /me/sessions
  .openapi(getMySessionsListRoute, getMySessionsListHandler)
  // DELETE /me/sessions/{id}
  .openapi(deleteMySessionRoute, deleteMySessionHandler)
  // GET /{id}, after the `/me` routes so it can't intercept them
  .openapi(getUserRoute, getUserHandler);

export default usersRouter;
