---
description: Publish a MyST document on The Stacks with the raven command line tool.
---

# Quickstart with MyST

To publish a [MyST](https://mystmd.org) document:

1. Write the document, with its contributors and license in the frontmatter
2. Log in with the `raven` command line tool
3. Create a draft
4. Edit and push changes
5. Set the subject, and release

You need an account that [can publish](#authors:who-can-publish), and the `raven` command line tool.
Until the tool is published with the public repository, email [support@thestacks.org](mailto:support@thestacks.org) for a copy, then put `raven` on your `PATH`.
For install tips and more commands, see [](#authors:raven-cli).
If you write in Google Docs, see [](./quickstart-google-docs.md).

% TODO: once the CLI is on GitHub releases, link the CLI reference install section here instead.

## Step 1: Write the document

If you're new to MyST, the [MyST quickstart](https://mystmd.org/guide/quickstart-myst-documents) is a short introduction. You don't need to build the project with `myst`: The Stacks renders the document itself.
You can build it with `myst` to see how it looks, but check it on The Stacks too, because the two can render differently.

Save the following as `paper.md`, with your own name and ORCID iD:

````md
---
title: How ravens plan ahead
subtitle: Evidence from caching and tool use
abstract: |
  This work reviews evidence that ravens plan for future needs.
license: CC-BY-4.0
keywords: [Perspective, corvids, planning]
authors:
  - name: Alice Example
    orcid: 0000-0002-1825-0097
    roles: [Conceptualization, Writing]
---

## Background

Scrub jays cache food with the future in mind {cite}`10.1038/35106560`.

```{figure} https://upload.wikimedia.org/wikipedia/commons/b/b8/Corvus_corax_%28NPS%29.jpg
:label: fig-raven
:alt: A common raven perched on a rock

A common raven (_Corvus corax_). Public domain, U.S. National Park Service.
```

{numref}`fig-raven` shows a raven.
````

The frontmatter fills in the publication's fields:

- `title`, `subtitle`, and `abstract` become the title, subtitle, and **Purpose**. The rest of the file is the _body_.
- `keywords` become the tags. Include the [publication type](#authors:pub-types), such as `Perspective` here.
- `license` is `CC-BY-4.0` or `CC0-1.0`. See [which to pick](#authors:publication-fields).
- `authors` are the contributors. An author whose ORCID iD or email matches a Stacks user is added to the byline with the listed `roles`. Authors who don't match a user are reported as warnings and left out. See [](#authors:contributors).

The frontmatter can't set the **Subject**. You pick it on the draft page in Step 5.
For local images, BibTeX files, and supported MyST features, see [](./write-myst.md).

## Step 2: Log in

```sh
raven auth login https://api.thestacks.org
```

This opens The Stacks in your browser to approve the login. Run `raven auth status` to check who you're logged in as.

(quickstart-myst:create)=
## Step 3: Create a draft

Check what would happen without creating anything, then create the draft:

```sh
raven pubs create paper.md --dry-run
raven pubs create paper.md
```

`raven` reports any warnings, such as an author it couldn't match or a citation it couldn't resolve, and prints a link to the draft.
Open it to see how the publication will look.

The community is where the publication lives, and its members are notified when you release. Set it on the draft page, or add `--org <community-slug>` to `pubs create` (run `raven orgs list` to find the slug).

## Step 4: Edit and push changes

Edit `paper.md` and replace the draft with it, as often as you like:

```sh
raven pubs push paper.md
```

:::{important}
`paper.md` is the source of truth. `push` replaces the title, subtitle, abstract, body, and tags, so edits to those on the draft page are lost.
:::

(quickstart-myst:release)=
## Step 5: Set the subject, and release

Open the draft link.

1. In {gui}`Details`, pick a **Subject**. It's required.
2. Check the [Import issues and Figures](./edit-page.md) sections for problems.
3. Click {gui}`Release publication…`, confirm that all byline authors consent, and release. See [](#authors:release) for the full steps.

:::{important}
The license, subject, slug, and DOI are locked once the publication is released.
:::

Your publication is now live. To change it later, edit `paper.md`, run `raven pubs push paper.md --new-version` to open a draft for the next version, and release it from the draft page. See [](./versions-and-dois.md).
