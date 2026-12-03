---
description: Fixes for common problems with importing, formatting, figures, citations, releasing, and DOIs.
---

# Troubleshooting

Each entry describes a problem, how to fix it, and where to read more.
For anything that looks wrong after an import, start with the **Import issues** and **Figures** sections on the [draft page](#authors:edit-page).

## Import

### The import fails or The Stacks can't read the doc

- Set the doc's sharing to {gui}`Anyone with the link` as {gui}`Viewer`.
- Share every Drive file the doc references, such as images and videos, the same way. If even one file is private, the import fails.
- Paste a Google Doc URL. The draft interface doesn't accept other sources.

See [](#authors:import-google-doc) and [](#authors:before-import).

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

Every `:src:` must be a public URL. Placeholder text or an empty value fails the import.
See [](#authors:media).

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
