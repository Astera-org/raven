---
description: Publications, versions, organizations, roles, and who can do what.
---

# Content model and permissions

## Publications and versions

A **publication** is a series of **versions**.
Each version is a **draft** until it's released, and then it's **published**.
A publication can have at most one draft at a time: the next version.

A publication carries a title, subtitle, abstract, body, license, tags, subjects, contributors, linked assets, and optional feedback and social embeds.
Its slug, license, subject, and concept DOI are fixed at first release.

**Licenses**: Raven supports CC BY, CC BY-SA, CC BY-ND, CC BY-NC, CC BY-NC-SA, CC BY-NC-ND, and CC0. A frontend chooses which to offer. The Stacks offers CC BY and CC0.

**Tags and publication types**: tags are free-form. A deployment can treat some tags as publication types, as The Stacks does.

## Contributors

Contributors are users credited with [CRediT](https://credit.niso.org/) roles and one or more organization affiliations.
A **byline** flag marks the authors named in the citation.
Being a contributor doesn't grant edit rights.

(concepts:organizations)=
## Organizations, members, and roles

An **organization** is an institution that users belong to.
Its members can list it as an affiliation, and attach publications to it.
In The Stacks' interface, the organizations attached to a publication are called its **communities**.

- **Members** belong to an organization for a time window. Membership has a start and an optional end date, and rights end when it does.
- **Organization admins** (the `ADMIN` role on a membership) manage the organization's settings and members, and can edit and release its publications.
- **Site admins** manage the whole server.

(concepts:permissions)=
## Who can do what

```{list-table}
:header-rows: 1

* - Action
  - Who
* - **Create** a publication
  - Site admins, and active users who are current members of an organization listed in [`PUBLICATION_CREATOR_ORGS`](#deployers:publishing-orgs)
* - **Edit** a publication's draft
  - Its owner (the user who created it), and admins of any organization attached to it
* - **Release** a publication
  - Its owner, if it has no organization or the owner is a current member of an attached organization. Otherwise, an admin of an attached organization
```

## DOIs

When an organization has DOI minting on, each publication gets a **concept DOI**, and each version gets a **version DOI** (the concept DOI plus `.N`).
They're reserved as drafts at DataCite and registered on release. All minted DOIs use the deployment's `DATACITE_PREFIX`.

An author may instead record a **self-managed DOI** registered elsewhere.
Which organizations are offered this is currently built into Raven. See [](../deployers/stacks-specific.md).
