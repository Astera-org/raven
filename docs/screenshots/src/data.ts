/** The seeded content every screenshot relies on. See shots/seed.setup.ts. */

export const HOST_ORG = { name: "Example Lab", slug: "example-lab" };

// Creating publications requires membership in one of the backend's
// PUBLICATION_CREATOR_ORGS. docker-compose.yml seeds this one.
export const CREATOR_ORG = { name: "Radial", slug: "radial" };

/** Released. Used by the reader and version shots. */
export const PUBLICATION_SLUG = "docs-example";

/** Filled in but never released. Used by the shots of the creation flow. */
export const DRAFT_SLUG = "docs-example-draft";

/**
 * Released. Used only by the comment shots, which add a comment on every run,
 * so the comment count on the other publications stays fixed.
 */
export const COMMENTS_SLUG = "docs-example-comments";

/**
 * The passage of the PubTemplate doc that the seeded passage comment on
 * `docs-example-comments` is anchored to.
 */
export const COMMENTED_PASSAGE =
  "Use GoogleDoc styling (Heading 1, Heading 2, etc.) to delineate sections.";

export const PASSAGE_COMMENT_BODY =
  "Do Heading 3 sections also appear in the table of contents, or only the first two levels?";

/** The test user's display name, set by TEST_USER_FIRST_NAME/LAST_NAME in docker-compose.yml. */
export const USER_DISPLAY_NAME = "Ada Example";

export const CONTRIBUTOR_ROLE = "Conceptualization";

export const PUB_TYPE_TAG = "Result";

/**
 * "Pub Template (docs screenshots)" in The Stacks shared drive: a copy of the
 * PubTemplate doc without its figures. The original's figure files aren't
 * shared publicly, so their uploads failed and blocked release. Must stay
 * shared as "Anyone with the link".
 */
export const PUBTEMPLATE_URL =
  "https://docs.google.com/document/d/1LwY_ymLD8EerXMVVeZa_AvJWZf-7NBTOGNmwEPj2uqI/edit";

/**
 * Never released. Imported from IMPORT_ISSUES_DOC_URL, which is broken on
 * purpose, for the shots of the draft page's Figures and Import issues.
 */
export const IMPORT_ISSUES_SLUG = "docs-example-import-issues";

/**
 * A public Google Doc with a figure that fails to upload, figures with bad
 * sources and a stray directive close. Must stay shared as "Anyone with the
 * link".
 */
export const IMPORT_ISSUES_DOC_URL =
  "https://docs.google.com/document/d/1oirSl-FC8mJ6LKHZ93M-m02oDao_f2MrDxqEUmqO4yo/edit";

/** ORCID's own fictitious test iD (Josiah Carberry), shown as Ada's linked iD. */
export const EXAMPLE_ORCID = "0000-0002-1825-0097";

/**
 * A Google Doc that doesn't exist, so the import fails the way an unshared
 * doc's does (see fakeImportAccount in `src/import-account.ts`).
 */
export const UNSHARED_DOC_URL =
  "https://docs.google.com/document/d/1ThisDocIsNotSharedWithTheStacks00000000000/edit";
