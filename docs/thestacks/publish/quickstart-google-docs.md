---
description: A quick guide to getting a publication on The Stacks from a Google Doc.
---

# Quickstart with Google Docs

To publish from a Google Doc:

1. Import the document
2. Check the import
3. Add the contributors
4. Pick a community, license, and subject
5. Release the publication

Make sure you [can publish](#authors:who-can-publish) first. If you write in MyST, see [](./quickstart-myst.md).

(authors:import-google-doc)=

## Step 1: Import the document

For this quickstart, import the Google Doc pub template.
It shows common formatting and [Google Docs directives](#format:directives), and makes a good starting point.

[Google Doc Template](https://docs.google.com/document/d/1f1pNvIOJ7necaCLHxc6WR2hNkRWqFkIia1hGTOyuU-w/edit?tab=t.0#heading=h.89rs1guw2zhk)

:::{tip}
The Stacks needs to read the doc and any Drive files it uses.
The template is public and accessible to {gui}`Anyone with the link`.
To keep your own doc private, share it as a {gui}`Viewer` with the import account address shown under the link field.
See [](#authors:share-google-doc).
:::

Click {gui}`Create a pub` in the navigation bar, paste the link, and click {gui}`Import`.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/quickstart--import-google-doc.png
:label: quickstart:import-google-doc
:alt: The Create a pub page, with a Google Doc link pasted into the field and an Import button.
:align: center

Paste the link to the Google Doc and click {gui}`Import`.
```

The Stacks uses the first paragraph in the "Title" style as the _title_, and the subtitle and abstract directives as the _subtitle_ and _abstract_.
Everything else, including figures and citations, becomes the _body_.

You land on the draft page. Changes save automatically, and you can come back any time from {gui}`Publications` in your account.

## Step 2: Check the import

Before filling in details, scroll to two sections on the draft page:

- **Import issues** lists problems The Stacks found in your doc, with a link to each spot.
- **Figures** shows each figure and whether it imported correctly.

Fix problems in the Google Doc, then re-import it. See [](./edit-page.md).

## Step 3: Add the contributors

In {gui}`Details`, click {gui}`Add contributor` and search for each person.
Pick one or more [CRediT roles](https://credit.niso.org/) for each.

Contributors are affiliated with the publication's community by default.
You can change this, and add more than one affiliation.

Turn on {gui}`Byline` for the contributors who signed off on the publication.
Byline authors appear in the citation, and the others are credited as contributors. See [](#authors:contributors).

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/quickstart--contributors.png
:label: quickstart:contributors
:alt: The contributors table with one contributor, a Conceptualization role, and the Byline toggle turned on.
:align: center

Each contributor has an affiliation, CRediT roles, and a {gui}`Byline` toggle.
```

(quickstart:pick-a-community)=

## Step 4: Pick a community, license, and subject

Still in {gui}`Details`:

- **Community**: where the publication lives. Its members are notified when you release.
- **License**: **CC BY** or **CC0**. See [which to pick](#authors:publication-fields).
- **Subject**: the field the work belongs to. It's **required**.
- **Tags**: add the [publication type](#authors:pub-types), such as {gui}`Result`, {gui}`Method`, or {gui}`Idea`.
- **DOI**: if your organization mints DOIs, one is created for you when you release. See [](#authors:doi-options).

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/quickstart--details.png
:label: quickstart:details
:alt: The Details section of a draft, showing the contributors table, the License field, and the Community field.
:align: center

The {gui}`Details` section of the draft.
```

:::{important}
The license, subject, slug, and DOI are locked once the publication is released.
:::

## Step 5: Release the publication

When everything required is filled in, click {gui}`Release publication…` at the bottom of the draft.
Confirm that all byline authors consent, and release. See [](#authors:release) for the full steps.

Your publication is now live. To change it later, release a new version. See [](./versions-and-dois.md).
