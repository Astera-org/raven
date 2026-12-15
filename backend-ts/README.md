# Raven Backend (TypeScript)

REST API for the Raven scholarly publication platform. Handles publications, versioning, contributors, organizations, comments, notifications, and authentication.

**Stack:** Node.js 24 · TypeScript · [Hono](https://hono.dev/) · MySQL (Drizzle ORM) · S3

---

## Getting started

```bash
pnpm install
```

Copy and fill in `raven.toml` (see [Configuration](#configuration)):

```bash
pnpm dev          # dev server with watch (port 7001)
pnpm build        # compile to dist/
pnpm start        # run compiled output
```

### Database

```bash
pnpm db:migrate   # apply pending migrations
pnpm db:generate  # generate migrations from schema changes
pnpm db:push      # push schema directly (dev only)
```

`db:migrate` skips migrations unless `MIGRATION_DATABASE_URI` is set.

---

## Configuration

The server reads `raven.toml` (or a path set via `RAVEN_CONFIG`). Environment variables override TOML values when set.

| Key                               | Default                               | Description                                                                                                                                                                                                            |
| --------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URI`                    | —                                     | MySQL connection string (required)                                                                                                                                                                                     |
| `MIGRATION_DATABASE_URI`          | —                                     | MySQL connection string for migrations. If unset, MySQL migrations are skipped                                                                                                                                         |
| `PG_DATABASE_URI`                 | —                                     | Postgres connection string for the job queue (required). `MIGRATION_PG_DATABASE_URI` defaults to it                                                                                                                    |
| `BASE_URL_WEB`                    | —                                     | Frontend origin (used in emails, CORS)                                                                                                                                                                                 |
| `BASE_URL_ADMIN`                  | —                                     | Admin UI origin                                                                                                                                                                                                        |
| `BASE_URL_API`                    | —                                     | API origin                                                                                                                                                                                                             |
| `SERVER_HOST`                     | `0.0.0.0`                             | Bind address                                                                                                                                                                                                           |
| `SERVER_PORT`                     | `7001`                                | Listen port                                                                                                                                                                                                            |
| `SERVER_DEBUG`                    | `false`                               | Development mode: readable logs, no log file, database queries logged at `debug`, and session cookies that work over plain HTTP. Keep it off in production                                                             |
| `ENVIRONMENT`                     | —                                     | Set to `production` in production. Otherwise notification emails are only logged and auth rate limiting is off                                                                                                         |
| `JWT_SECRET_KEY`                  | `dev-secret-key-change-in-production` | Signs notification unsubscribe links. Must be set in production                                                                                                                                                        |
| `BETTER_AUTH_SECRET`              | `CHANGE_ME`                           | BetterAuth secret. Must be set in production                                                                                                                                                                           |
| `AWS_*`                           | —                                     | S3 credentials, bucket, and endpoints (see `raven.example.toml` for a local S3-compatible service like Garage)                                                                                                         |
| `IMG_DIR`                         | `imgs/`                               | Local folder for user and organization avatars. Use a persistent volume                                                                                                                                                |
| `MAILGUN_API_KEY`                 | —                                     | Outbound email                                                                                                                                                                                                         |
| `MAILGUN_API_URL`                 | The Stacks' Mailgun domain            | Mailgun messages endpoint, like `https://api.mailgun.net/v3/<your-domain>/messages`                                                                                                                                    |
| `DATACITE_*`                      | —                                     | DOI registration credentials                                                                                                                                                                                           |
| `DATACITE_PREFIX`                 | —                                     | DOI prefix for all minted DOIs. DOIs are only minted for organizations with DOI minting enabled.                                                                                                                       |
| `DATACITE_PUBLISHER`              | `The Stacks`                          | Publisher name in DOI metadata. When it's `The Stacks`, Astera Institute is also added as the hosting institution, so change it for other deployments.                                                                 |
| `ORCID_*`                         | —                                     | ORCID OAuth                                                                                                                                                                                                            |
| `GOOGLE_CLIENT_*`                 | —                                     | Google OAuth                                                                                                                                                                                                           |
| `GOOGLE_SERVICE_ACCOUNT_KEY_JSON` | —                                     | A Google service account's JSON key, on one line, so Raven can import Google Docs and Drive media shared with it. Unset, only public files can be imported. See _Set up a Google service account_ in the deployer docs |
| `PUBLICATION_CREATOR_ORGS`        | `Arcadia Science, Radial`             | Comma-separated names of the organizations whose members can create publications. Site admins always can. Change it for other deployments                                                                              |
| `REQUIRE_EMAIL_VERIFICATION`      | `true`                                | Email/password accounts must verify their email to sign in, so `MAILGUN_API_KEY` must be set. Google and ORCID sign-in are unaffected                                                                                  |
| `LOG_LEVEL`                       | `info`                                | Lowest level logged: `trace`, `debug`, `info`, `warn`, `error` or `fatal`                                                                                                                                              |
| `LOG_TO_FILE`                     | On unless `SERVER_DEBUG`              | Also write logs to a file, besides stdout                                                                                                                                                                              |
| `LOG_SCRUB_SENSITIVE`             | On unless `SERVER_DEBUG`              | Leave values that identify people out of logs and traces. Always on by default in production                                                                                                                           |
| `LOG_FILE`                        | `logs/raven.log`                      | Log file path, relative to the working directory                                                                                                                                                                       |
| `LOG_ROTATION`                    | `daily`                               | Start a new log file `daily`, `hourly`, or every given number of seconds                                                                                                                                               |
| `LOG_MAX_SIZE`                    | `50m`                                 | Start a new log file at this size, like `50m` or `1g`. Old files are kept                                                                                                                                              |
| `OTLP_ENDPOINT`                   | —                                     | OTLP/HTTP base URL to send logs, traces and metrics to, like `http://collector:4318`. Raven adds `/v1/traces` and so on. Unset, nothing is sent                                                                        |
| `OTLP_HEADERS`                    | —                                     | Headers sent with each export, usually to sign in, as `key=value` pairs separated by commas, like `Authorization=Basic abc123`. Values can be URL-encoded                                                              |
| `OTLP_SIGNALS`                    | `traces`, `logs`, `metrics`           | Which signals to send to `OTLP_ENDPOINT`, as a list or comma-separated                                                                                                                                                 |
| `OTLP_SERVICE_NAME`               | `raven-backend`                       | The service name logs, traces and metrics are sent under                                                                                                                                                               |
| **Astera Specific Below**         | -                                     | -                                                                                                                                                                                                                      |
| `LINEAR_*`                        | -                                     | Our contact-us form uses the data to create a Linear task, which requires these keys                                                                                                                                   |
| `PDF_QUEUE_URL`                   | —                                     | SQS queue that gets a message when a non-MyST version is published. Nothing in the open-source repos reads it, so leave it unset                                                                                       |

---

## API routes

All routes are prefixed with `/api`.

| Prefix                    | Purpose                                                                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------- |
| `/auth`                   | Login, signup, token refresh, ORCID/Google SSO                                                     |
| `/users`                  | User profiles, search, avatar upload                                                               |
| `/publications`           | Publications and versioned content                                                                 |
| `/comments`               | Threaded comments with text anchors                                                                |
| `/orgs`                   | Organization management                                                                            |
| `/files`                  | Serve files from IMG_DIR (local filesystem)                                                        |
| `/notifications`          | In-app and email notifications                                                                     |
| `/sitemap`                | XML sitemap                                                                                        |
| `/health`                 | Health check                                                                                       |
| **Astera Specific Below** | -                                                                                                  |
| `/contact-us`             | [Astera specific] Accepts form data that is submitted to linear, contingent on the above variables |

---

## Project structure

```
src/
├── index.ts          # Entry point — starts the server
├── app.ts            # Hono app, middleware, route wiring
├── config.ts         # Config loading from raven.toml
├── db/
│   ├── index.ts      # DB connection
│   └── schema.ts     # Drizzle schema
├── lib/
│   ├── auth.ts       # BetterAuth setup
│   ├── mail.ts       # Mailgun email
│   ├── media.ts      # S3 image upload
│   └── references.ts # Reference extraction
├── api-v0/           # v0 routes, also served under /api
└── api-v1/           # v1 routes
```

For how MyST publications are stored and built, see [MyST publications](../docs/raven/developers/myst-publications.md).

---

## Testing

```bash
pnpm test         # run unit tests (vitest)
pnpm typecheck    # type-check without emitting
DATACITE_NAME="[user]" DATACITE_PASSWORD="[pass]" DATACITE_PREFIX="[prefix]" pnpm exec vitest run datacite-live.test  # Run datacite-live tests
```

Integration tests use `tests/raven.test.toml` and a real database. See the [integration tests README](../tests/README.md) for the full test environment setup.

---

## Authentication

- **Sessions** — BetterAuth (`/api/auth2/*`), as a cookie or a bearer token
- **Passwords** — BetterAuth's hash; legacy Werkzeug hashes (scrypt, PBKDF2) still verify and are upgraded on sign-in
- **SSO** — ORCID OAuth, Google OAuth
