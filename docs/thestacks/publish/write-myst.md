---
description: What MyST features The Stacks supports, and how to work with the raven command line tool.
---

# Write in MyST

You can write a publication in [MyST Markdown](https://mystmd.org) and publish it with the `raven` command line tool.
See [](./quickstart-myst.md) to get started, and [](#authors:cite-myst) for citations.

(authors:convert-to-myst)=
## Convert LaTeX or other formats to MyST

The Stacks doesn't import LaTeX yet, but LLM tools are good at converting LaTeX, and similar sources, to MyST.
Check the result, especially:

- **Citations**: declare your `.bib` files. See [](#authors:cite-myst).
- **Figures**: check the image paths. The `raven` tool uploads local images for you.
- **Custom macros**: check that each one renders.

Run `raven pubs create paper.md --dry-run` to check local file paths.
The dry run doesn't check citations or rendering, so review the warnings and the rendered draft after you create it.

(format:myst-limits)=
## MyST feature support

The Stacks shows each MyST publication as a single page, and doesn't build a MyST project. Some MyST features don't work yet:

- **Files**: `{include}`, `{literalinclude}` and `{embed}` aren't supported. Images and figures can be local files when you use the `raven` command line tool, which uploads them. Otherwise they need absolute URLs.
- **Raw HTML** is left out of the page.
- **Citations** are either DOIs or entries in your own BibTeX files. Citations by bibliography key, such as ``{cite}`smith2020` `` or `@smith2020`, are resolved when `raven` sends your `.bib` files with the document. See [](#authors:cite-myst). A `{bibliography}` directive has no effect: The Stacks builds the reference list from the works you cite.
- **Code cells** (`{code-cell}`) show their code, but it isn't run, so there are no outputs.
- **Project features**: `{toc}` and `{index}` have no effect, and MyST plugins aren't loaded.
- **Math macros** in the frontmatter `math` setting aren't applied on the page yet.

:::{dropdown} Section numbering details
The frontmatter `numbering` setting works as it does in `myst build`, so a heading reference such as `§[%s](#sec-methods)` shows the section's number.
`headings: true` numbers `##` headings and below. `#` headings are numbered only with `title: true`, which counts the title first.
Math macros are kept with the document, so they'll apply once supported.
:::

When you create or update a MyST publication, The Stacks warns you about includes, embeds, raw HTML, and citations it can't link.

## Fields you set on the draft page

The frontmatter sets the title, subtitle, abstract, license, tags (`keywords`), and contributors (`authors`).
Set the **Subject**, community, additional assets, and feedback form on the [draft page](./edit-page.md) before you release.

### Contributor roles

Each author's `roles` can be the roles the draft page offers, such as `Conceptualization`, `Software`, or `Writing`, or the matching [CRediT roles](https://credit.niso.org/). An author with no role gets `Writing`.
See the [MyST frontmatter reference](https://mystmd.org/guide/frontmatter) for all frontmatter options.

(authors:raven-cli)=
## Working with the `raven` command line tool

For every command and flag, see the [CLI reference](xref:raven/developers/cli).

(authors:install-raven)=
### Install

`raven` is attached to each [release of Raven on GitHub](https://github.com/Astera-org/raven/releases/latest).
Download the archive for your computer, extract it, and put `raven` in a directory on your `PATH`:

- macOS with Apple silicon: `raven-<version>-darwin-arm64.tar.gz`
- macOS with an Intel processor: `raven-<version>-darwin-x64.tar.gz`
- Linux: `raven-<version>-linux-x64.tar.gz` or `raven-<version>-linux-arm64.tar.gz`
- Windows: `raven-<version>-windows-x64.zip`

For example, with the [GitHub CLI](https://cli.github.com) on a Mac with Apple silicon:

```bash
gh release download --repo Astera-org/raven --pattern 'raven-*-darwin-arm64.tar.gz'
tar -xzf raven-*-darwin-arm64.tar.gz
mkdir -p ~/.local/bin
mv raven ~/.local/bin/
raven --version
```

If your shell then can't find `raven`, add `~/.local/bin` to your `PATH`, or move `raven` to a directory that's already on it.

macOS blocks executables downloaded with a browser until they're notarized, which these aren't yet.
Download `raven` with `curl` or `gh release download`, or run `xattr -d com.apple.quarantine raven` after extracting it.

On Alpine Linux, or if you'd rather install with npm, see the [CLI reference](xref:raven/developers/cli).

### Local files

Local images and BibTeX files work at paths relative to the document. `raven` uploads them with it.

### MyST projects

A MyST project (a directory with `myst.yml`) works too. Pass the directory instead of the file, and add `--page <file>` if the project has more than one page.

### How `raven` tracks your publication

`raven pubs create` records the link between your file and the publication in `.raven/publications.json`, so later commands know which publication to update. Keep this file with your document.

### Choose the slug

The slug is the part of the URL that identifies the publication, as in `thestacks.org/publications/<slug>`. The Stacks generates it from the title.
To choose your own, add `--slug <your-slug>` to `pubs create`. You can also change it on the draft page until release.

### What `push` changes

`raven pubs push` replaces the title, subtitle, abstract, and body with the file's contents, replaces all tags with `keywords`, and adds any new authors to the contributors.
Before the first release, it also applies `license` when set. Keep your intended tags and license in the file, including any changes made on the draft page.

Once the publication is released, `push` refuses until you add `--new-version`, which opens a draft for the next version.

### When `push` refuses to overwrite

If the draft changed on the server since your last push, `push` refuses to overwrite it. To merge:

1. Run `raven pubs get paper.md --draft --rebuild > server.md` to see the draft as MyST.
2. Merge the changes into `paper.md`.
3. Push again.

### Release

You can't release from the command line yet.
Set the subject on the draft page and release from there. See [](#authors:release).
`raven pubs publish paper.md` prints the address of the draft page to release from.
