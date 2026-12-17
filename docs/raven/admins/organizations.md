---
description: Add organizations and members, assign admins, and turn on DOI minting.
---

# Organizations

(admins:organization)=
An organization is an institution, like a lab, program, or university, that authors belong to.
Authors can only list an organization as an affiliation, or attach a publication to it, if it exists in Raven and they're a member of it.
In The Stacks, the organizations a publication is attached to are called its communities.

## Add an organization

1. In the [admin UI](#admins:admin-ui), go to {gui}`Organizations` and click {gui}`New organization` ([site admins](#admins:roles) only).
2. Look up the organization on [ror.org](https://ror.org). If it has a ROR ID, put it in the ROR field.
3. Open the organization and click {gui}`Add member` for each author who needs this affiliation.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/raven/organizations--new-organization.png
:label: organizations:new-organization
:width: 40%
:alt: The New organization panel, with Name, Slug, Profile, ROR and DOI Suffix Prefix fields and a DOI Minting toggle.
:align: center

The {gui}`New organization` panel. Put the ROR ID in the {gui}`ROR` field.
```

## Organization settings

```{list-table}
:header-rows: 1

* - Setting
  - What it does
* - **Name, Slug, Profile**
  - How the organization appears. The slug is used in URLs and in the CLI (`raven orgs list`).
* - **ROR**
  - The organization's [ROR](https://ror.org) ID, included in metadata.
* - **DOI Minting**
  - See [](#admins:doi-minting).
* - **Unlisted**
  - Hides the organization from public organization lists. Only site admins see it there.
```

% TODO: document the DOI Suffix Prefix setting.

(admins:members)=
## Members and admins

Open an organization to see its members. Click {gui}`Add member` to add one, and pick their role:

- **Member**: can use the organization as an affiliation and attach publications to it. If the organization is allowed to publish, members can create publications.
- **Admin**: can also manage the organization's settings and members, and **edit and release its publications**.

Memberships can end. When a membership ends, that person loses the rights that came with it.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/raven/organizations--organization-page.png
:label: organizations:organization-page
:width: 75%
:alt: The Example Lab organization page, showing its settings, member and publication counts, and a members table with an Add member button.
:align: center

An organization's page lists its members. Click {gui}`Add member` to add one.
```

## Let an organization publish

Being a member of an organization doesn't by itself let someone publish.
The organization must also be listed in the deployment's [`PUBLICATION_CREATOR_ORGS`](#deployers:publishing-orgs) setting, which a deployer changes.

## RSS feeds

Each organization gets an RSS feed of its publications at an endpoint like:

```
<your-api>/api/publications/rss/<organization>
```

Where `<organization>` is the organization's slug, the last part of its profile URL.
For older links, the organization's name with hyphens for spaces also works.

For example, The Stacks deployment serves [Arcadia Science's feed](https://api.thestacks.org/api/publications/rss/arcadia-science) and documents it for readers in [RSS feeds](xref:thestacks#api:rss-feed).

Feed items link to `thestacks.org` by default, not to your deployment's `BASE_URL_WEB` ([backend settings](../deployers/configuration.md#backend-settings)).
To link them to your own site, add `?domain=<your-site>` to the feed URL.

(admins:doi-minting)=
## Turn on DOI minting

DOI minting registers a DOI with [DataCite](https://datacite.org) for each of an organization's publications.
Organization admins and site admins can turn it on with {gui}`DOI Minting` in the organization's settings.
