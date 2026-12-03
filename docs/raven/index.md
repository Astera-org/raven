# Raven documentation

Raven is open source, API-first software for running a scientific publishing platform on your own infrastructure.
It's developed by [Astera](https://astera.org) and licensed under BSD 3-Clause.
Read [About Raven](./about.md) for its principles and how it will evolve.

:::{note} Looking for The Stacks?
[The Stacks](https://thestacks.org) is Astera's own Raven deployment.
Its guides for readers and authors are in [The Stacks docs](xref:thestacks).
:::

## What Raven does

- **Publish from where authors write**: currently supporting Google Docs import, or MyST Markdown with the `raven` command line tool. All imports produce the same publication structure.
- **Versions and DOIs**: every change is a new version. Concept and version DOIs are registered with DataCite for organizations that turn on minting.
- **Linked to the scholarly record**: contributors with CRediT roles and ORCID iDs, and organizations with ROR IDs.
- **Organizations and roles**: members and admins, structured within organizations. See [](./concepts/content-model.md).
- **Discussion**: threaded comments, including comments on a passage, with time-limited edits and withdrawal.
- **Notifications**: by email and in the app, with per-type settings.
- **Machine-readable output**: Markdown, JSON, and a MyST document tree for every publication, plus sitemaps and RSS.
- **Accounts**: password sign-up with optional email verification and bot protection, and browser-approved login for the CLI. 
- **An admin UI** for organizations, users, publications, and DOI metadata audits.

## Raven and The Stacks

(about:raven-and-the-stacks)=
The Stacks is an _opinionated deployment of Raven_, run by Astera.
As a "lighthouse customer", it drives Raven's development and shows what Raven can do.
Some of its behavior is still built into Raven. See [](./deployers/stacks-specific.md).

Any organization can [deploy its own Raven](./deployers/index.md) with its own workflow, design, publishing policies, and access controls.

Raven has no reader-facing website of its own. To deploy, you run Raven and build or adapt a frontend on its API.
See [Raven's architecture](#architecture) for how the pieces fit together.

### Names

:::{glossary}
Raven
: The open source backend: the API and database, the [admin UI](#admins:admin-ui), and the `raven` CLI. Its code is in the [raven repository](https://github.com/Astera-org/raven).

The Stacks
: Astera's hosted publishing service at [thestacks.org](https://thestacks.org), which runs on Raven.

thestacks
: The [repository](https://github.com/Astera-org/thestacks) for the frontend of The Stacks. We use this name only for the repository.

frontend
: The website that authors and readers use. It gets its data from Raven's [HTTP API](https://api.thestacks.org/api/v1/docs) and renders publications ([see how rendering works](#developers:myst-publications)).
:::

## Guides

:::{listing}
:source: toc
:display: list
:::
