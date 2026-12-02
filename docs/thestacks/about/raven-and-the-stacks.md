---
description: How Raven, the software, relates to The Stacks, the website.
---

(about:raven-and-the-stacks)=

# Raven and The Stacks

Raven is the backend that powers The Stacks.
The Stacks is an _opinionated deployment of Raven_, and is Astera's hosted service for the Astera and Arcadia communities.
The Stacks is a "lighthouse customer" that drives Raven's development, and demonstrates some things you can do with it.

Any organization can [deploy its own Raven instance](xref:raven/deployers).
This allows you to change the workflow, UI, publishing policies, or access controls to suit your needs.
See [Raven's architecture](https://docs.thestacks.org/raven/deployers/architecture/) for how they fit together.

## Names

:::{glossary}
Raven
: The open source backend: the API and database, the [admin UI](xref:raven#admins:admin-ui), and the `raven` CLI. Its code is in the [raven repository](https://github.com/Astera-org/raven).

The Stacks
: Astera's hosted publishing service at [thestacks.org](https://thestacks.org), which runs on Raven.

thestacks
: The [repository](https://github.com/Astera-org/thestacks) for the frontend of The Stacks. We use this name only for the repository.

frontend
: The website that authors and readers use. It gets its data from Raven's [HTTP API](https://api.thestacks.org/api/v1/docs) and renders publications ([see how rendering works](xref:raven#developers:myst-publications)).
:::
