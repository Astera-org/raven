---
description: Choose what a publication's preview image shows when someone shares its link.
---

# Social preview image

(authors:social-preview)=
When someone shares a link to your publication on Slack, LinkedIn, Bluesky, or another site, the site shows a **preview image**.
The Stacks draws one for every released publication: its title on a dark background, with an optional type label above, a byline below, and a figure beside it.

## What you can set

```{list-table}
:header-rows: 1

* - Field
  - What it shows
  - If you leave it out
* - `previewPubTypeText`
  - A short label above the title
  - Your [publication type](#authors:pub-types), from your tags, or no label if you have none
* - `previewTitleText`
  - The title, for example a shorter one than the publication's
  - The latest released version's title
* - `previewBylineText`
  - A byline below the title
  - Your publication's organization, or no byline if it has none
* - `previewFigureUrl`
  - An image in a white card beside the title, like a key figure. It must be a file stored on The Stacks, such as the URL of one of your draft's media files.
  - No card, and the title gets the full width
```

A title too long for its space is shrunk, then cut off with "…". A label or byline too long for one line is cut off the same way.

To show no label or no byline where the default would show one, set the field to an empty string, `""`.
An empty title or figure is the same as leaving it out.

## Set the preview

Send all the fields at once with `PUT`. Any field you leave out is cleared.

```bash
curl -X PUT https://api.thestacks.org/api/v1/publications/p/<slug>/preview-image \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"previewPubTypeText": "Resource", "previewBylineText": "Arcadia Science"}'
```

Anyone who can [edit the publication](#authors:who-can-edit) can set its preview.
The change takes effect right away, even for a released publication, without releasing a new version.

## Check it

- **The settings**: `GET` the same URL.
- **The image**: open `https://thestacks.org/publications/<slug>/social-preview.png`. It's a PNG, 2400 × 1260 pixels.

Sites that have already shown your link may keep their copy of the old image for a while.
