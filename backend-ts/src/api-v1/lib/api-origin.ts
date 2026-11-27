import { type Config } from "#src/config.js";

/**
 * The API's origin, for absolute URLs. BASE_URL_API is documented as
 * configurable either with or without the `/api` suffix (see
 * raven.example.toml), while v1 is always mounted at `/api/v1` (see app.ts),
 * so callers append `/api/v1` rather than trusting the configured suffix.
 */
export function apiOrigin(cfg: Pick<Config, "BASE_URL_API">): string {
  return cfg.BASE_URL_API.replace(/\/api$/, "");
}
