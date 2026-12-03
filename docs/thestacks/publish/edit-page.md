---
description: Check your import, edit content, and manage a draft before release.
---

# The draft page

(authors:edit-page)=
Every publication is prepared on its draft page, whether you imported a Google Doc or pushed a MyST file.
Changes save automatically. The header shows the save status, and warns you if you go offline.

The page has these sections, top to bottom.

% TODO(STACKS-831): add screenshots of the Figures and Import issues sections.

## Content

The title, subtitle, abstract (shown to readers as **Purpose**), and body, with a word count and reading time.

For an imported Google Doc:

- **Edits here stay here.** They don't sync back to your doc. If you edit a field on this page, a banner lists the fields that now differ from the doc.
- **Re-import** replaces the title, subtitle, abstract, and body with the doc's current content. Any edits made here are lost.
- **Switch to a different doc** with the Google Doc button if you imported the wrong one or moved to a new copy.

:::{tip} Pick one source of truth
Either keep the Google Doc as the source and re-import after changes, or import once and edit here from then on. Mixing the two loses edits.
For MyST, your `.md` file is always the source, and `raven pubs push` replaces edits made here.
:::

### Full editor

Open the full editor to edit the body with formatting tools. It's locked while an import is still running.

## Figures

**Check your media.** Lists each figure in the body with its import status.
If a figure failed, fix it in your source document and re-import. Click a figure to jump to it in the editor.

## Import issues

**Check your import.** Lists problems The Stacks found in your source document, such as a directive it couldn't read.
Each issue links to the spot in the editor. This is the first place to look when something looks wrong.
Also see [](./troubleshooting.md).

## Details

Contributors, license, community, tags, slug, DOI, subject, additional assets, and feedback form.
See [](#authors:publication-fields).

## Version description

Only shown when you're preparing a new version of a released publication.
Describe what changed and why. Readers see it in the version history. See [](#authors:versions).

## Release

- **Release tasks** lists anything still required.
- **Release publication…** (or **Release new version…**) opens the release dialog. See [](#authors:release).
