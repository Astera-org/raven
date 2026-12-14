import { getConfig } from "#src/config.js";
import { type Publication } from "#src/db/schema.js";
import { normalizeSocialPreview } from "#src/lib/social-preview/social-preview.js";
import { apiOrigin } from "#v1/lib/api-origin.js";
import { type SocialPreviewResponse } from "#v1/routes/publications/route-responses/social-preview.js";

export function buildSocialPreviewResponse(
  publication: Pick<Publication, "id" | "socialPreview">
): SocialPreviewResponse {
  return {
    ...normalizeSocialPreview(publication.socialPreview),
    links: [
      {
        rel: "self",
        href: `${apiOrigin(getConfig())}/api/v1/publications/id/${publication.id}/preview-image`,
      },
    ],
  };
}
