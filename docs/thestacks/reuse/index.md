---
description: Read publications from code, and know which parts of the API are stable.
---

# API guide

Everything on The Stacks is open to reuse. Publications are licensed CC BY or CC0.
Each is available as Markdown, JSON, and a structured document tree, so you can build feeds, overlays, meta-analyses, or tools for AI agents.

- **Fetch one publication in another format**: see [](./formats.md).
- **Find all publications**: use the publications sitemap or an organization's RSS feed. See [](./formats.md).
- **Build on the API**: read on.

## The API

The Stacks API is at `https://api.thestacks.org/api/v1`.
The [API reference](https://api.thestacks.org/api/v1/docs) lists every endpoint with its parameters and responses.
List endpoints are paginated. See the reference for the parameters.

### Stable and alpha endpoints

Each endpoint is marked **stable** or **alpha** (`x-stability-level` in the [OpenAPI document](https://api.thestacks.org/api/v1/openapi.json)):

- **Stable** endpoints only change in backwards-compatible ways. Build on these.
- **Alpha** endpoints can change in any way. Expect to update your code.

Today, most read endpoints are **alpha**, including listing published publications, getting a publication by slug, and the organization endpoints.
Getting a specific version by slug (`GET /publications/p/{slug}/versions/{versionNumber}`) is stable.
For a dependable read path, use the [formats](./formats.md) URLs or that stable endpoint.
See [how Raven will evolve](xref:raven/about).

### Log in

You don't need an account to read published publications. You need one to create, edit, or publish.

- **From a script**: use the [`raven` command-line tool](xref:raven/developers/cli), which logs in for you.
- **Calling the API directly**: protected endpoints take a bearer token in the `Authorization` header.

% TODO: explain how to get a token without the CLI.

### API versions

Build new tools on `/api/v1`.
The `.md` and `.json` publication URLs in [](./formats.md) use an older API, whose JSON field names differ, like `version_number` instead of `versionNumber`.

### Deprecated endpoints

When an endpoint is replaced, the [API reference](https://api.thestacks.org/api/v1/docs) marks it deprecated and names its replacement.
A deprecated endpoint keeps working, but it may get a sunset date, after which it returns `410 Gone`.
Responses from an endpoint with a sunset date carry these headers:

- `Deprecation`: when the endpoint was deprecated, like `@1793577600` ([RFC 9745](https://www.rfc-editor.org/rfc/rfc9745)).
- `Sunset`: when it starts returning `410 Gone`, like `Mon, 03 May 2027 00:00:00 GMT` ([RFC 8594](https://www.rfc-editor.org/rfc/rfc8594)).
- `Link`: the replacement endpoint (`rel="successor-version"`) or a migration guide (`rel="deprecation"`), if there is one.

Check your tools for these headers, and move to the replacement before the sunset date.

## Reuse and attribution

Check each publication's license in its metadata: the `license` field in the Markdown frontmatter or JSON.
For **CC BY**, credit the byline authors and link to the publication, ideally its version DOI.
**CC0** needs no credit, but a link helps others find the source.

To work on Raven itself, see the [Raven developer guide](xref:raven/developers).
