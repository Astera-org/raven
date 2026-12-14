import { type SocialPreview } from "#src/db/schema.js";
import {
  existsPreviewImage,
  resolvePreviewImageSource,
} from "./preview-image-source.js";

export const DEFAULT_SOCIAL_PREVIEW_TYPE = "org.thestacks.default/v1";
/** The layouts clients know how to draw; a new one gets its own type. */
export const SOCIAL_PREVIEW_TYPES = [DEFAULT_SOCIAL_PREVIEW_TYPE] as const;

export type NormalizedSocialPreview = {
  type: string;
  previewPubTypeText: string | null;
  previewTitleText: string | null;
  previewBylineText: string | null;
  previewFigureUrl: string | null;
};

export function normalizeSocialPreview(
  preview: SocialPreview | null | undefined
): NormalizedSocialPreview {
  return {
    type: preview?.type ?? DEFAULT_SOCIAL_PREVIEW_TYPE,
    previewPubTypeText: preview?.previewPubTypeText ?? null, // Empty string allowed
    previewTitleText: preview?.previewTitleText || null,
    previewBylineText: preview?.previewBylineText ?? null, // Empty string allowed
    previewFigureUrl: preview?.previewFigureUrl || null,
  };
}

/**
 * The settings to store: `previewFigureUrl` checked and made absolute. Fails
 * with a message for `previewFigureUrl` when it isn't a file we store.
 */
export async function prepareSocialPreview<T extends SocialPreview>(
  preview: T
): Promise<{ ok: true; settings: T } | { ok: false; figureError: string }> {
  if (!preview.previewFigureUrl) return { ok: true, settings: preview };

  const source = resolvePreviewImageSource(preview.previewFigureUrl);
  if (!source) {
    return {
      ok: false,
      figureError:
        "Must be a file we store: a media asset or an /api/v1/files URL",
    };
  }
  if (!(await existsPreviewImage(source))) {
    return { ok: false, figureError: "No file exists at this URL" };
  }
  return { ok: true, settings: { ...preview, previewFigureUrl: source.url } };
}
