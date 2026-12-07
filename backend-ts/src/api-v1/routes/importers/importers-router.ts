import type { AppEnv } from "#src/types/hono.js";
import { OpenAPIHono } from "@hono/zod-openapi";
import { getImportersHandler, getImportersRoute } from "./get-importers.js";

const app = new OpenAPIHono<AppEnv>();

const importersRouter = app
  // GET /
  .openapi(getImportersRoute, getImportersHandler);

export default importersRouter;
