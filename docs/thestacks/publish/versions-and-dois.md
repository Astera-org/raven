---
description: Update a published publication, and choose how it gets a DOI.
---

# Versions and DOIs

(authors:versions)=
## Drafts and versions

Each publication is a series of versions.
You edit a version as a draft, and it becomes public when you release it.
Every change to a released publication, even a typo fix, is released as a new version.

## Start a new version

Open the publication and click {gui}`Edit` in its header.
This opens a draft of the next version, with the content and details of the current one.
If a draft of the next version already exists, {gui}`Edit` opens that draft instead.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/versions-and-dois--edit-button.png
:label: versions:edit-button
:alt: The header of a released publication, with an Edit button next to its Result tag.
:align: center

Click {gui}`Edit` to start a new version.
```

Make your changes on the draft.
Changes to both the content and the details ship with the next version, except for [fields locked at first release](#authors:publication-fields).

A new version needs a version description that says what changed and why.
Readers see it in the version history.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/versions-and-dois--version-description.png
:label: versions:version-description
:alt: The Version description section of the draft, with the text "Corrected the growth rate units in Figure 2."
:align: center

Describe what changed in the {gui}`Version description` section.
```

## Release the new version

Click {gui}`Release new version…` at the bottom of the draft.
The version description is filled in as the release note. Confirm that all byline authors consent, and click {gui}`Release new version`.
The steps are the same as a [first release](#authors:release).

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/versions-and-dois--release-dialog.png
:label: versions:release-dialog
:alt: The release dialog for a new version, with the consent checkbox ticked and the release note filled in.
:align: center
:width: 60%

The version description is filled in as the release note.
```

Releasing a new version makes its version DOI permanent.

(authors:doi-options)=
## DOI options

The DOI field on the draft page shows the options open to you.

**Your organization mints DOIs.**
A DOI is created for you when you release, so you don't need to do anything.
To see it sooner, click {gui}`Mint draft DOI`.
Before release you can click {gui}`Show DOI info` to see the metadata that will be registered with DataCite, and {gui}`Update DataCite draft` after changing details.
When you release, The Stacks updates the metadata and registers the DOI.

**You registered a DOI elsewhere.**
If your organization allows it, you can enter a DOI you registered elsewhere, for example through Crossref or DataCite, and click {gui}`Save self-managed DOI`.
If this option is offered, a DOI is required before release.
The Stacks can't update the metadata of a self-managed DOI, so keep it up to date yourself.
You can change it with {gui}`Change DOI` until release.

**Neither.**
The field says your organization can't mint DOIs yet. Ask your organization's admin to turn on [DOI minting](xref:raven#admins:doi-minting).
You can still release without a DOI.

(authors:dois)=
## How DOIs work

If your organization has [DOI minting](xref:raven#admins:doi-minting) turned on, each publication gets two kinds of DOI:

- **Concept DOI**: one for the publication as a whole. Its metadata updates only when you release a new version, not while you edit a draft.
- **Version DOI**: one per version, formed by adding `.N` to the concept DOI, like `10.82153/pff0-ck46.2`. Version DOIs are shown in the version dropdown.

DOIs are reserved as drafts while you work, and become public when you release.
