---
description: Fill in each field, credit contributors, tag your work, and release.
---

# Publication details and release

Bring in your content first ([Google Docs](./quickstart-google-docs.md) or [MyST](./quickstart-myst.md)), and check it on the [draft page](./edit-page.md).

(authors:publication-fields)=
## Publication fields

```{list-table}
:header-rows: 1

* - Field
  - Required?
  - Description
* - **Title**
  - Yes
  - A declarative statement of what the work is.
* - **Subtitle**
  - No
  - Smaller text below the title. A phrase or sentence of impact, up to 280 characters.
* - **Abstract**
  - No
  - Shown to readers as **Purpose**: a short framing, such as _"This work introduces/investigates/evaluates…"_, like an editor's note at the top of a journal article.
* - **Body**
  - Yes
  - Your content.
* - **Contributors**
  - Yes
  - See [](#authors:contributors).
* - **License**
  - Yes
  - [CC BY](https://creativecommons.org/licenses/by/4.0/) lets others share and adapt your work if they credit you. It's the most common choice for research. [CC0](https://creativecommons.org/publicdomain/zero/1.0/) waives all copyright, and suits raw data. **Locked after release.**
* - **Community**
  - No
  - Where the publication lives. Its members are notified when you release, and contributors are affiliated with it by default. You can pick more than one. See [](#authors:communities).
* - **Tags**
  - At least one
  - The [publication type](#authors:pub-types), plus any other tags. See [](#authors:tags).
* - **Slug**
  - Yes
  - The identifier in the URL, as in `thestacks.org/publications/<slug>`. Generated from the title. Letters, numbers, and hyphens. **Locked after release.**
* - **DOI**
  - Depends
  - See [](#authors:doi-options). **Locked after release.**
* - **Subject**
  - Yes
  - The field the work belongs to. It's sent as metadata when the DOI is registered. **Locked after release.**
* - **Additional assets**
  - No
  - Links to code, data, protocols, or materials that live outside The Stacks.
* - **Feedback**
  - No
  - A link to a form (for example Tally or Typeform) that's embedded on the publication so readers can give structured feedback.
```

The {gui}`Details` section shows how many fields are set.

(authors:contributors)=
## Contributors and byline authors

Contributors follow the [CRediT taxonomy](https://credit.niso.org/) for contributor roles. Not all contributors appear on the byline.

- **Contributors** include everyone who worked on the publication, even in a minor role. They receive credit but may not be deeply familiar with the work as a whole.
- **Byline authors** are the contributors named in the citation. They are generally the people accountable for the publication if questions about its quality arise.

Click {gui}`Add contributor` to add each contributor, pick their CRediT roles, and turn on {gui}`Byline` for the byline authors.
Being a contributor doesn't give someone edit access. See [](#authors:who-can-edit).

(authors:tags)=
## Tags

- Add one [publication type](#authors:pub-types).
- Optionally add an indication of status: **`Feedback requested`**, **`Revised after community feedback`**, **`Not actively updating`**, or **`Paused`**.
- Type to create any other tag. Readers can find tagged work with a [`tag:` search](#readers:tag-search).

Your organization may have its own tagging rules, such as a program tag on every publication.

(authors:release)=
## Release

When every required field is filled in, the {gui}`Release publication…` button at the bottom of the draft becomes available.
If something is still missing, a list above the button tells you what to fix.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/quickstart--release-bar.png
:label: creating:release-bar
:alt: The Ready to release? bar, with Save draft and Release publication buttons.
:align: center
:width: 75%

Click {gui}`Release publication…` when you are ready.
```

In the release dialog:

1. Check the slug.
2. Confirm that all byline authors have consented to the release.
3. Optionally add a release note.
4. Click {gui}`Release publication`.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/quickstart--release-dialog.png
:label: creating:release-dialog
:alt: The release dialog, with the consent checkbox ticked, an empty Release note field and a Release publication button.
:align: center
:width: 60%

Confirm that the byline authors consent, then release the publication.
```

When you release:

- The publication goes live on The Stacks, and a PDF is created.
- Members of its communities are notified.
- The license, subject, slug, and DOI are locked.
- Its DOIs, if any, are registered and become public.

To change the publication after release, publish a new version. See [](./versions-and-dois.md).
