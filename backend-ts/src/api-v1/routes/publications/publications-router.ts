import type { AppEnv } from "#src/types/hono.js";
import { OpenAPIHono } from "@hono/zod-openapi";
import { deleteDraftHandler, deleteDraftRoute } from "./delete-draft.js";
import {
  deletePublicationHandler,
  deletePublicationRoute,
} from "./delete-publication.js";
import { deleteSidecarHandler, deleteSidecarRoute } from "./delete-sidecar.js";
import {
  getCandidateOrgsHandler,
  getCandidateOrgsRoute,
} from "./get-candidate-orgs.js";
import {
  getDoiEligibilityHandler,
  getDoiEligibilityRoute,
} from "./get-doi-eligibility.js";
import { getDoiHandler, getDoiRoute } from "./get-doi.js";
import {
  getDraftBibliographyHandler,
  getDraftBibliographyRoute,
} from "./get-draft-bibliography.js";
import {
  getDraftContentHandler,
  getDraftContentRoute,
} from "./get-draft-content.js";
import { getDraftHandler, getDraftRoute } from "./get-draft.js";
import { getDraftsHandler, getDraftsRoute } from "./get-drafts.js";
import {
  getPreviewImageByIdHandler,
  getPreviewImageByIdRoute,
} from "./get-preview-image-by-id.js";
import {
  getPreviewImageBySlugHandler,
  getPreviewImageBySlugRoute,
} from "./get-preview-image-by-slug.js";
import {
  getPreviewImageHandler,
  getPreviewImageRoute,
} from "./get-preview-image.js";
import {
  getPublicationByIdHandler,
  getPublicationByIdRoute,
} from "./get-publication-by-id.js";
import {
  getPublicationBySlugHandler,
  getPublicationBySlugRoute,
} from "./get-publication-by-slug.js";
import {
  getPublicationCommentListHandler,
  getPublicationCommentListRoute,
} from "./get-publication-comment-list.js";
import {
  getPublicationDoiHandler,
  getPublicationDoiRoute,
} from "./get-publication-doi.js";
import {
  getPublicationDraftHandler,
  getPublicationDraftRoute,
} from "./get-publication-draft.js";
import {
  getPublicationVersionByIdHandler,
  getPublicationVersionByIdRoute,
} from "./get-publication-version-by-id.js";
import {
  getPublicationVersionBySlugHandler,
  getPublicationVersionBySlugRoute,
} from "./get-publication-version-by-slug.js";
import {
  getPublicationsHandler,
  getPublicationsRoute,
} from "./get-publications.js";
import {
  getSidecarListHandler,
  getSidecarListRoute,
} from "./get-sidecar-list.js";
import { getSidecarHandler, getSidecarRoute } from "./get-sidecar.js";
import {
  getVersionSidecarListHandler,
  getVersionSidecarListRoute,
} from "./get-version-sidecar-list.js";
import { patchDraftHandler, patchDraftRoute } from "./patch-draft.js";
import {
  patchPublicationHandler,
  patchPublicationRoute,
} from "./patch-publication.js";
import { patchSidecarHandler, patchSidecarRoute } from "./patch-sidecar.js";
import { postDoiHandler, postDoiRoute } from "./post-doi.js";
import {
  postDraftByIdHandler,
  postDraftByIdRoute,
} from "./post-draft-by-id.js";
import {
  postDraftBySlugHandler,
  postDraftBySlugRoute,
} from "./post-draft-by-slug.js";
import {
  postDraftMediaAssetHandler,
  postDraftMediaAssetRoute,
} from "./post-draft-media-asset.js";
import {
  postPublicationsHandler,
  postPublicationsRoute,
} from "./post-publications.js";
import { postPublishHandler, postPublishRoute } from "./post-publish.js";
import {
  postVersionSidecarHandler,
  postVersionSidecarRoute,
} from "./post-version-sidecar.js";
import { postVersionHandler, postVersionRoute } from "./post-version.js";
import { putDoiHandler, putDoiRoute } from "./put-doi.js";
import {
  putDraftBibliographyHandler,
  putDraftBibliographyRoute,
} from "./put-draft-bibliography.js";
import {
  putDraftContentHandler,
  putDraftContentRoute,
} from "./put-draft-content.js";
import {
  putPreviewImageByIdHandler,
  putPreviewImageByIdRoute,
} from "./put-preview-image-by-id.js";
import {
  putPreviewImageBySlugHandler,
  putPreviewImageBySlugRoute,
} from "./put-preview-image-by-slug.js";
import {
  putPreviewImageHandler,
  putPreviewImageRoute,
} from "./put-preview-image.js";

const app = new OpenAPIHono<AppEnv>();

const publicationsRouter = app
  /** No existing publication specified */

  // GET /
  .openapi(getPublicationsRoute, getPublicationsHandler)
  // POST /
  .openapi(postPublicationsRoute, postPublicationsHandler)
  // GET /drafts (deprecated: GET /users/me/publications?state=draft)
  .openapi(getDraftsRoute, getDraftsHandler)

  /** Existing publication by ID */

  // GET /id/{id}
  .openapi(getPublicationByIdRoute, getPublicationByIdHandler)
  // PATCH /id/{id} (deprecated: PATCH /id/{id}/draft)
  .openapi(patchPublicationRoute, patchPublicationHandler)
  // DELETE /id/{id}
  .openapi(deletePublicationRoute, deletePublicationHandler)
  // GET /id/{id}/draft
  .openapi(getDraftRoute, getDraftHandler)
  // PATCH /id/{id}/draft
  .openapi(patchDraftRoute, patchDraftHandler)
  // POST /id/{id}/draft
  .openapi(postDraftByIdRoute, postDraftByIdHandler)
  // DELETE /id/{id}/draft
  .openapi(deleteDraftRoute, deleteDraftHandler)
  // GET /id/{id}/draft/content
  .openapi(getDraftContentRoute, getDraftContentHandler)
  // PUT /id/{id}/draft/content
  .openapi(putDraftContentRoute, putDraftContentHandler)
  // GET /id/{id}/draft/bibliography
  .openapi(getDraftBibliographyRoute, getDraftBibliographyHandler)
  // PUT /id/{id}/draft/bibliography
  .openapi(putDraftBibliographyRoute, putDraftBibliographyHandler)
  // POST /id/{id}/draft/media-assets
  .openapi(postDraftMediaAssetRoute, postDraftMediaAssetHandler)
  // POST /id/{id}/publish (deprecated: POST /id/{id}/versions)
  .openapi(postPublishRoute, postPublishHandler)
  // GET /id/{id}/candidate-orgs
  .openapi(getCandidateOrgsRoute, getCandidateOrgsHandler)
  // GET /id/{id}/doi
  .openapi(getDoiRoute, getDoiHandler)
  // GET /id/{id}/doi/eligibility
  .openapi(getDoiEligibilityRoute, getDoiEligibilityHandler)
  // PUT /id/{id}/doi - Stores an externally managed DOI in the DB
  .openapi(putDoiRoute, putDoiHandler)
  // POST /id/{id}/doi - Mints a DOI for a draft
  .openapi(postDoiRoute, postDoiHandler)
  // POST /id/{id}/versions
  .openapi(postVersionRoute, postVersionHandler)
  // GET /id/{id}/versions/{versionId}
  .openapi(getPublicationVersionByIdRoute, getPublicationVersionByIdHandler)
  // GET /id/{id}/versions/{versionNumber}/sidecars
  .openapi(getVersionSidecarListRoute, getVersionSidecarListHandler)
  // POST /id/{id}/versions/{versionNumber}/sidecars
  .openapi(postVersionSidecarRoute, postVersionSidecarHandler)
  // GET /id/{id}/sidecars
  .openapi(getSidecarListRoute, getSidecarListHandler)
  // GET /id/{id}/sidecars/{sidecarId}
  .openapi(getSidecarRoute, getSidecarHandler)
  // PATCH /id/{id}/sidecars/{sidecarId}
  .openapi(patchSidecarRoute, patchSidecarHandler)
  // DELETE /id/{id}/sidecars/{sidecarId}
  .openapi(deleteSidecarRoute, deleteSidecarHandler)
  // GET /id/{id}/preview-image
  .openapi(getPreviewImageByIdRoute, getPreviewImageByIdHandler)
  // PUT /id/{id}/preview-image
  .openapi(putPreviewImageByIdRoute, putPreviewImageByIdHandler)

  /** Existing publication by slug - get only */

  // GET /p/{slug}
  .openapi(getPublicationBySlugRoute, getPublicationBySlugHandler)
  // POST /p/{slug}/draft
  .openapi(postDraftBySlugRoute, postDraftBySlugHandler)
  // GET /p/{slug}/versions/{versionId}
  .openapi(getPublicationVersionBySlugRoute, getPublicationVersionBySlugHandler)
  // GET /p/{slug}/preview-image
  .openapi(getPreviewImageBySlugRoute, getPreviewImageBySlugHandler)
  // PUT /p/{slug}/preview-image
  .openapi(putPreviewImageBySlugRoute, putPreviewImageBySlugHandler)

  /**
   * Existing publication by ID or slug. Registered last so `GET /id/doi`,
   * `GET /p/doi`, `GET /id/draft`, `GET /p/draft`, `GET /id/comments` and
   * `GET /p/comments` keep reaching the routes above.
   */

  // GET /{idOrSlug}/comments
  .openapi(getPublicationCommentListRoute, getPublicationCommentListHandler)
  // GET /{idOrSlug}/doi
  .openapi(getPublicationDoiRoute, getPublicationDoiHandler)
  // GET /{idOrSlug}/draft
  .openapi(getPublicationDraftRoute, getPublicationDraftHandler)
  // GET /{idOrSlug}/preview-image
  .openapi(getPreviewImageRoute, getPreviewImageHandler)
  // PUT /{idOrSlug}/preview-image
  .openapi(putPreviewImageRoute, putPreviewImageHandler);

export default publicationsRouter;
