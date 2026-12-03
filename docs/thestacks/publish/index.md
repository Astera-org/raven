---
description: Who can publish, who can edit your publication, what you agree to, and how to choose a path.
---

# Author guide

The Stacks gives authors control: you decide **what you publish, when you publish, and how it appears**.
You can publish results, as you would for a journal, but also ideas, datasets, methods, open questions, and experiments that didn't work.
See [](./publication-types.md).

(authors:who-can-publish)=
## Who can publish

:::{warning}
Anyone can read and comment on The Stacks, but publishing is currently limited to the Astera Institute and its affiliated organizations.
See [Can I publish on The Stacks?](https://thestacks.org/about#can-i-publish-on-the-stacks) for details.
If you'd like to publish here in the future, [let us know](https://forms.gle/trozK1JUNf2hn9uF9) and we'll note your interest as we expand.
:::

To create a publication, your account must belong to an organization that can publish on The Stacks.
If you should have access but can't create a pub, ask your organization's admin to add you, or email [support@thestacks.org](mailto:support@thestacks.org).

(authors:who-can-edit)=
## Who can edit and release your publication

- **You**, as the person who created it, can always edit it. You can release it if you're a member of its [community](#authors:communities), or if it has no community.
- **Admins of its communities** can also edit and release it. This lets a lab or program help its authors.
- **Contributors** are credited on the publication, but adding someone as a contributor doesn't let them edit it.

## Before you publish

Publishing on The Stacks is different from submitting to a journal:

- **It goes live immediately.** There's no review step before release. Review happens in public, in the comments.
- **It's permanent.** Publications and their DOIs are part of the scientific record. You can release new versions, but you can't simply take a publication down later.
- **You agree to the [Terms of use](https://thestacks.org/terms).** In particular, you confirm that every byline author consents to the release, and that you have permission for any third-party material you include.
- **It should be the full record.** The Stacks is for scientific work. Deposit the data, code, and other outputs behind your work publicly, and link them as [additional assets](#authors:publication-fields).

(format:source-format)=
## Choose how to write

```{list-table}
:header-rows: 1

* - If you write in…
  - Use
  - Start with
* - **Google Docs** (best supported)
  - Import from the web
  - [](./quickstart-google-docs.md), then [](./formatting.md)
* - **MyST Markdown**
  - The `raven` command-line tool
  - [](./quickstart-myst.md), then [](./write-myst.md)
```

Either way, you finish on the same [draft page](./edit-page.md), where you check the import, add details, and release.

(authors:other-formats)=
### My document isn't in Google Docs or MyST

The Stacks only imports Google Docs and MyST today. We plan to support more formats in the future.
Until then, convert your document to one of the two. Here are some tips for other common formats...

- **LaTeX and other text formats**: LLM tools are good at converting these to MyST. See [](#authors:convert-to-myst) for what to check.
- **Word (`.docx`)**: upload it to Google Drive, open it as a Google Doc, and import that.
  Expect to go back and forth with the [pub template](#authors:import-google-doc) a few times, because the converted doc may not match it exactly.
  For example, Word equations become equation objects, which break the import, so rewrite them as [LaTeX](#authors:math).
  LLM tools are good at spotting the edits a doc needs: give one the template and your converted doc, and ask what to change.
  See [](./formatting.md) for what carries over.

## The publishing path

1. **Plan**: pick a [publication type](./publication-types.md), and browse [things to try](./things-to-try.md) for interactive figures, video, code, and more.
2. **Write**: in [Google Docs](./formatting.md) or [MyST](./write-myst.md), with [citations](./citations.md).
3. **Check and describe**: on the [draft page](./edit-page.md), then fill in the [publication details](./create-and-release.md).
4. **Release**: see [](#authors:release).
5. **Revise**: publications are living documents. Respond to comments, and [release new versions](./versions-and-dois.md).
