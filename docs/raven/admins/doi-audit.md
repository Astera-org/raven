---
description: Check that DOI metadata at DataCite matches Raven, and fix differences.
---

# DOI metadata

Raven keeps its own copy of each publication's DOI metadata and registers it with DataCite.
The DOI metadata page checks that the two still match, for example after you edit a publication's metadata or DataCite records are changed by hand.

## Run an audit

1. In the [admin UI](#admins:admin-ui), go to {gui}`DOI metadata`.
2. Start an audit. It runs in the background and checks each DOI against DataCite.
3. When it finishes, the page lists DOIs whose metadata differs.

## Compare and fix a DOI

Open a DOI from the results to see Raven's metadata and DataCite's side by side, with the differing fields highlighted.
If Raven's version is correct, push the differing fields to DataCite.

If DataCite's version is correct, first [edit the publication's DOI metadata](#admins:edit-doi-metadata) in Raven, then compare again.
