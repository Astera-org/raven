---
description: What's currently built in for The Stacks, and what to change for your deployment.
---

# Behavior specific to The Stacks

Raven aims to have nothing specific to The Stacks.
Some of The Stacks' choices are still built in while the project is young. Check these before you deploy.

## In Raven

```{list-table}
:header-rows: 1

* - Behavior
  - Where
  - What to do
* - **Self-managed DOIs** are only offered to members of one organization, set in code
  - `backend-ts/src/api-v1/routes/publications/get-doi-eligibility.ts`
  - Nothing, unless you need self-managed DOIs. Then you'll need a code change for now.
* - **`DATACITE_PUBLISHER`** defaults to `The Stacks`, which also adds Astera Institute as the hosting institution
  - Backend config
  - Set your own publisher name.
* - **Contact form** creates a task in Astera's Linear (`LINEAR_*`)
  - `backend-ts/src/api-v0/routes/contact-us.ts`
  - Leave `LINEAR_*` unset if you don't use it.
* - **Admin UI branding** uses The Stacks logos
  - `admin-ui/app/components/icons/`
  - Replace the logo components.
* - **Comment editing** is allowed for one hour after posting, and only until someone replies ([why?](xref:thestacks#decisions:comment-editing))
  - `backend-ts/src/api-v0/routes/comments.ts`
  - Nothing, unless your policy differs. Then you'll need a code change for now.
* - **Comments are withdrawn, not deleted**: a placeholder stays in the thread and the author's name is removed ([why?](xref:thestacks#decisions:comment-withdrawal))
  - `backend-ts/src/api-v0/routes/comments.ts`
  - Nothing, unless your policy differs. Then you'll need a code change for now.
```

% TODO: confirm the contact form fails safely without LINEAR_* settings.

## In The Stacks' website

If you adapt The Stacks' website:

```{list-table}
:header-rows: 1

* - Behavior
  - Where
* - Citations use a **fixed citation style**
  - `frontend/app/components/publication/CiteButton.tsx`
* - Only **CC BY and CC0** are offered, though Raven supports seven licenses
  - `frontend/app/pages/publications/[slug]/change/components/DetailsSection.tsx`
* - **Publication types** are The Stacks' list, contains nine preset options
  - Same file
* - Branding, About, Terms, and Privacy pages
  - `frontend/app/pages/`
```
