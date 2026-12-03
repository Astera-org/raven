---
description: Configure the backend and admin UI, decide who can publish, and create the first site admin.
---

# Configure a deployment

## Backend settings

```{include} ../../../backend-ts/README.md
:start-after: ## Configuration
:end-before: ## API routes
```

(deployers:publishing-orgs)=
**Who can publish**: only site admins and current members of the organizations named in `PUBLICATION_CREATOR_ORGS` (in the table above) can create publications.
Its default is The Stacks' own organizations, so set it for your deployment.
List each organization by its name, as it appears in the admin UI.
The backend reads this setting only at startup, so restart it after a change.

### Settings not yet in the table above

**Sign-up protection**

```{list-table}
:header-rows: 1

* - Key
  - What it does
* - `TURNSTILE_SECRET_KEY`
  - Turn on Cloudflare Turnstile bot protection for sign-up. Leave empty to turn it off.
```

% TODO: document SESSION_ELEVATION_MAX_AGE_SEC and DOI_RESOLVER_API.

**Storage**

```{list-table}
:header-rows: 1

* - Key
  - What it does
* - `AWS_S3_ENDPOINT`, `AWS_S3_PUBLIC_ENDPOINT`, `AWS_S3_PUBLIC_BASE_URL`, `AWS_REGION`
  - S3-compatible storage endpoints and the public URL for files. `AWS_REGION` defaults to `us-west-2`.
```

**Sign-in providers** (optional)

```{list-table}
:header-rows: 1

* - Key
  - What it does
* - `ORCID_CLIENT_ID`, `ORCID_CLIENT_SECRET`
  - ORCID sign-in and linking.
* - `ORCID_USE_SANDBOX`
  - Use ORCID's sandbox while testing.
* - `ORCID_REDIRECT_URI_BASE`
  - Base for the ORCID callback URL. Defaults to `BASE_URL_WEB`.
* - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
  - Google sign-in.
* - `DEVICE_VERIFICATION_PATH`
  - The frontend page where users approve a CLI login. The Stacks uses `/device`.
```

**Limits and content**

```{list-table}
:header-rows: 1

* - Key
  - What it does
* - `MEDIA_MAX_BYTES`, `BIBLIOGRAPHY_MAX_BYTES`
  - Upload size limits for media and bibliography files.
* - `MYST_MDAST_ENABLED`, `MYST_MDAST_CACHE_BYTES`, `MYST_MDAST_MAX_SOURCE_BYTES`
  - Serving MyST document trees: on or off, cache size, and the largest source parsed.
```

:::{note}
ORCID doesn't share email addresses, so users who sign up with ORCID get a placeholder email and won't receive email notifications.
:::

## Set up DataCite

To mint DOIs, set the `DATACITE_*` settings above, and change `DATACITE_PUBLISHER` from `The Stacks`.
Then an admin [turns on DOI minting](#admins:doi-minting) for each organization that needs it.

:::{warning} To be filled
How to get a DataCite account and DOI prefix.
:::

% TODO(STACKS-559): DataCite account and prefix setup.

## First run

The backend image runs database migrations on startup if `MIGRATION_DATABASE_URI` is set.

When `ENVIRONMENT` is `production`, the backend refuses to start while `JWT_SECRET_KEY` or `BETTER_AUTH_SECRET` still has its placeholder default.
Set both to real secrets before the first start.

To create the first [site admin](#admins:roles), run `node dist/scripts/seed-admin.js` in the backend container with these environment variables:

```{list-table}
:header-rows: 1

* - Variable
  - What it sets
* - `ADMIN_USERNAME`, `ADMIN_PASSWORD`
  - The site admin's username and password. Required: without them, the script does nothing.
* - `ADMIN_EMAIL`
  - The site admin's email. Defaults to `<ADMIN_USERNAME>@raven.local`.
* - `ADMIN_FIRST_NAME`, `ADMIN_LAST_NAME`
  - The site admin's name. Defaults to `Admin` and `User`.
* - `ADMIN_ORG_NAME`
  - An organization the script creates, with the site admin as its admin. Defaults to `Default Organization`.
```

Running the script again skips the user and organization if they already exist.
The local deployment runs it on every startup.

## Admin UI

```{include} ../../../admin-ui/README.md
:start-after: ## Production deployment
:end-before: ## Local docker-based deployment
```

## Log in as the first admin

Open the admin UI at your `BASE_URL_ADMIN` and log in with `ADMIN_USERNAME` (or `ADMIN_EMAIL`) and `ADMIN_PASSWORD`. Then:

1. [Create your organizations](#admins:organization), with ROR IDs where they exist. The seed script has already created one, named by `ADMIN_ORG_NAME`.
2. Add the name of each organization that may publish, including the seeded one if you'll use it, to [`PUBLICATION_CREATOR_ORGS`](#deployers:publishing-orgs), and restart the backend.
   This is a backend setting, not something you change in the admin UI. Members of organizations that aren't listed can't create publications; site admins always can.
3. Add members, and make at least one member of each organization an admin.
4. If you mint DOIs, [turn on DOI minting](#admins:doi-minting) for each organization.
5. Have a member of a listed organization create and release a test publication.
