---
description: Fixes for common problems with importing, formatting, figures, citations, releasing, and DOIs.
---

# Troubleshooting

Each entry describes a problem, how to fix it, and where to read more.
For anything that looks wrong after an import, start with the **Import issues** and **Figures** sections on the [draft page](#authors:edit-page).

## Import

### The import fails or The Stacks can't read the doc

First, check to make sure that the Google Doc URL is correct.
If it is, then the document needs to be shared with The Stacks.
You can do this by setting the sharing to {gui}`Anyone with the link`, which makes it public, or sharing it explicitly with the import account address shown in the error message.

```{figure} https://thestacks-public.s3.us-west-2.amazonaws.com/docs-images/stacks/troubleshooting--import-not-shared.png
:label: troubleshooting:import-not-shared
:alt: A warning under the link field that reads "We couldn't import that Google Doc", explains that the document wasn't found or isn't shared, and shows the import account's address with a copy button.
:align: center

When The Stacks can't read a doc, the error shows the address to share it with. Your address will differ from this example.
```

{gui}`Viewer` access is usually enough, but if that does not work, try increasing the access level to {gui}`Editor`.

If your Google Workspace blocks sharing outside your organization, ask an admin to allow the import account's address.

See [](#authors:share-google-doc).

### My document is in Word, LaTeX, or another format

The Stacks only imports Google Docs and MyST today. See [](#authors:other-formats) for how to convert yours.

### The import fails on an equation or a link

**Equation objects** (Insert → Equation) and **smart chips** (anything inserted by typing `@`) break the import.
Write math as [LaTeX](#authors:math) and paste links as plain text.
See [](#authors:what-carries-over).

### I can't find my draft

Unfinished drafts are listed in the {gui}`Your unfinished Pubs` section of the {gui}`Create a pub` page, and under {gui}`Publications` in your account.

### My edits on The Stacks disappeared after re-importing

Re-importing replaces the title, subtitle, abstract, and body with the content of the Google Doc.
Make changes in the doc instead. See [](#authors:edit-page).

### The title, subtitle, or abstract wasn't picked up

- The title is the first paragraph using the "Title" paragraph style.
- The subtitle goes directly after the title, in a `:::subtitle` block of 280 characters or fewer.
- The abstract goes in an `:::abstract` block.

See [](#authors:document-structure).

## Formatting

### A directive shows up as plain text

- Put the opener (`:::media`) and closer (`:::`) on their own paragraphs, with nothing else on the line, not even a leading space.
- Put each attribute on its own paragraph, formatted `:key: value`.
- Press Enter for a new paragraph, not Shift+Enter.
- Type directives as normal text, not in Google Docs' "Code block" element.

See [](#format:directives).

### Formatting, footnotes, or drawings are missing

The Stacks keeps semantic formatting but drops visual styling, footnotes, text boxes, drawings, suggested edits, and comments.
See [](#authors:what-carries-over).

### A section is missing from the table of contents

Only Heading 1 and Heading 2 appear in the table of contents.
See [](#authors:document-structure).

### The acknowledgments or competing interests block looks wrong

The heading inside each `bordered` block must be Heading 4.
See [](#authors:document-structure).

### A table has no header row, or its alignment is lost

Make every cell in a row bold to make it a header row. Column alignment isn't kept.
See [](#authors:tables).

### A code block isn't recognized

Paste the code with **Paste without formatting** (⌘+Shift+V or Ctrl+Shift+V), inside triple-backtick fences.
See [](#authors:code).

### Math doesn't render

Don't put bold or italic formatting inside the dollar signs, and put `$$` fences on their own paragraphs.
See [](#authors:math).

### A collapsible section looks wrong

Use only one `:::summary` per `:::details`, directly after the opener, and don't nest it inside another directive.
See [](#authors:collapsible).

### A link within the doc is broken

Pick the heading from "Headings and bookmarks", or check that a typed `#slug` matches the heading's current text.
See [](#authors:internal-links).

## Figures

### The import fails on a figure

Every `:src:` must be a public URL or a Google Drive file shared with The Stacks. Placeholder text or an empty value fails the import. A file download (`:type: file`) links readers to the file itself, so make that file public even if your doc is only shared with The Stacks.
See [](#authors:media).

### A figure couldn't be copied from Google Drive

The draft page lists each Drive file The Stacks couldn't read.
Share each file, or the folder it's in, with the import account address shown in the notice, or ask its owner to.
If the owner has turned off downloading for viewers, share it as an {gui}`Editor`.
Then click {gui}`Re-sync doc`. You can't release the publication until every figure is copied.
See [](#authors:share-google-doc).

### A figure doesn't float or wrap text

`left` and `right` only float narrow figures, roughly 65% width or less. The value must be lowercase.
See [](#authors:alignment).

### A figure's width is ignored

`:width:` needs a unit, like `100%` or `400px`.
See [](#authors:media).

### A figure reference isn't replaced with a number

Include the `#` (`:ref{#growth-curves}`), type it as plain text, and match the figure's `:id:` exactly. IDs are case-sensitive and can't contain underscores.
See [](#authors:ref-figure).

### Figures are numbered twice

The Stacks numbers figures automatically. Remove your own numbering from the captions.
See [](#authors:media).

### A YouTube video doesn't play

Use the embed URL, like `https://www.youtube.com/embed/0peLwtqQX7I`, not the `watch?v=` URL.
See [](#authors:alignment).

## Citations

### A citation is missing from the reference list

Only `:ref` links become citations. Select exactly the four characters `:ref` before adding the link, and separate citations in a row with a single space.
See [](#authors:cite-doi).

### A citation of software or a website doesn't resolve

The `url` in the `@Misc` entry must exactly match the `:ref` link, and the `:::bibtex` block goes at the end of the doc.
See [](#authors:cite-no-doi).

## Access and release

### I can't publish, or I don't see Create a pub

Publishing isn't open to everyone yet - we're focusing on "friends and family" of the Astera Institute.
If you should have access, ask your organization's admin to add you. See [](#authors:who-can-publish).

### The {gui}`Release publication…` button isn't available

A required field is still missing, often **Subject**. The list above the button tells you what to fix.
See [](#authors:release).

### I can't change the slug, license, subject, or DOI

These are locked at first release. See [](#authors:publication-fields).

### {gui}`Edit` opens an old draft

If a draft of the next version already exists, {gui}`Edit` opens it instead of starting a new one.
See [](#authors:versions).

## DOIs

### My publication has no DOI, or the DOI field says my organization can't mint DOIs

DOIs are only minted if your organization has DOI minting turned on. Ask your organization's admin, or enter a DOI you registered elsewhere if you're offered that option.
See [](#authors:doi-options).
