import { type MediaImportItem } from "#src/db/schema.js";
import {
  DRIVE_UNAVAILABLE_SHARE_MESSAGE,
  MEDIA_IMPORT_ERROR_MESSAGES,
} from "#src/lib/media/media-import-errors.js";
import { buildMediaUploadResponse } from "#v1/routes/imports/build-media-upload-response.js";
import { describe, expect, it } from "vitest";

const SHARE = {
  type: "share",
  provider: "google",
  principal: "raven@example.iam.gserviceaccount.com",
} as const;
const MAKE_PUBLIC = { type: "make-public", provider: "google" } as const;
const WITH_SHARING = [SHARE, MAKE_PUBLIC];
const WITHOUT_SHARING = [MAKE_PUBLIC];

const urlItem: Omit<MediaImportItem, "data"> = {
  id: "i1",
  batchId: "b1",
  ref: "raven-media://fig-1",
  media: {
    ref: "raven-media://fig-1",
    figureType: "image",
    source: { type: "url", url: "https://lh3.googleusercontent.com/a.png" },
  },
  status: "pending",
  s3Url: null,
  error: null,
  errorCode: null,
};

const bytesItem: Omit<MediaImportItem, "data"> = {
  ...urlItem,
  media: {
    ref: "raven-media://fig-1",
    figureType: "image",
    source: { type: "bytes", filename: "image.png", mimeType: "image/png" },
  },
};

describe("buildMediaUploadResponse", () => {
  it("returns a completed upload's URL and source", () => {
    expect(
      buildMediaUploadResponse(
        {
          ...urlItem,
          status: "completed",
          s3Url: "https://bucket/a.png",
        },
        []
      )
    ).toEqual({
      id: "i1",
      ref: "raven-media://fig-1",
      status: "completed",
      url: "https://bucket/a.png",
      source: { type: "url", url: "https://lh3.googleusercontent.com/a.png" },
      error: null,
    });
  });

  it("describes media that came with the document", () => {
    expect(buildMediaUploadResponse(bytesItem, [])).toMatchObject({
      url: null,
      source: { type: "bytes", filename: "image.png", mimeType: "image/png" },
    });
  });

  it("returns a failed upload's code and message, not its recorded error", () => {
    expect(
      buildMediaUploadResponse(
        {
          ...urlItem,
          status: "failed",
          error: "Failed to download https://... (HTTP 404)",
          errorCode: "unavailable",
        },
        WITH_SHARING
      ).error
    ).toEqual({
      code: "unavailable",
      message: MEDIA_IMPORT_ERROR_MESSAGES.unavailable,
    });
  });

  it("reports a generic failure for items failed without a code", () => {
    expect(
      buildMediaUploadResponse({ ...urlItem, status: "failed" }, []).error?.code
    ).toBe("failed");
  });

  it("has no error while a failed attempt is waiting to be retried", () => {
    expect(
      buildMediaUploadResponse(
        {
          ...urlItem,
          status: "active",
          error: "Failed to download https://... (HTTP 503)",
        },
        WITH_SHARING
      ).error
    ).toBeNull();
  });

  describe("an unavailable Google Drive file", () => {
    const driveItem: Omit<MediaImportItem, "data"> = {
      ...urlItem,
      media: {
        ...urlItem.media,
        source: {
          type: "url",
          url: "https://drive.google.com/file/d/1A2b3C/view",
        },
      },
      status: "failed",
      errorCode: "unavailable",
    };

    it("suggests sharing with the service account when one can be used", () => {
      expect(buildMediaUploadResponse(driveItem, WITH_SHARING).error).toEqual({
        code: "unavailable",
        message: DRIVE_UNAVAILABLE_SHARE_MESSAGE,
        resolutions: WITH_SHARING,
      });
    });

    it("keeps the usual message, and only suggests making it public, without a usable service account", () => {
      expect(
        buildMediaUploadResponse(driveItem, WITHOUT_SHARING).error
      ).toEqual({
        code: "unavailable",
        message: MEDIA_IMPORT_ERROR_MESSAGES.unavailable,
        resolutions: WITHOUT_SHARING,
      });
    });

    it.each(["download-blocked", "download-quota-exceeded"] as const)(
      "doesn't suggest sharing for %s, which sharing can't fix",
      (errorCode) => {
        expect(
          buildMediaUploadResponse({ ...driveItem, errorCode }, WITH_SHARING)
            .error
        ).toEqual({
          code: errorCode,
          message: MEDIA_IMPORT_ERROR_MESSAGES[errorCode],
        });
      }
    );
  });

  it("suggests no fix for media outside Google Drive", () => {
    expect(
      buildMediaUploadResponse(
        { ...urlItem, status: "failed", errorCode: "unavailable" },
        WITH_SHARING
      ).error
    ).toEqual({
      code: "unavailable",
      message: MEDIA_IMPORT_ERROR_MESSAGES.unavailable,
    });
  });
});
