import { describe, expect, it } from "vitest";
import {
  api,
  expectValidationError,
  fixtureBytes,
  makeUser,
  PERMISSION_DENIED,
  registerUserWithId,
  seedOrg,
  seedOrgMember,
  seedPublication,
  seedSiteAdmin,
  UNAUTHENTICATED,
} from "./helpers.js";

const DEFAULT_TYPE = "org.thestacks.default/v1";

async function seedOwnedPublication(
  state: "PUBLISHED" | "DRAFT" | "DELETED",
  slug: string
) {
  const { client: owner, user, userId, userIds } = await registerUserWithId();
  const pub = await seedPublication({
    slug,
    ownerId: userId,
    state,
    title: "Raman spectroscopy may assist natural therapeutic discovery",
  });
  return { owner, user, userId, userIds, pub };
}

function preview(id: string) {
  return `/api/v1/publications/id/${id}/preview-image`;
}

describe("social preview settings", () => {
  it("are empty until set, then replaced whole by PUT", async () => {
    const { owner, pub } = await seedOwnedPublication(
      "PUBLISHED",
      "preview-settings-pub"
    );

    const initial = await api().get(preview(pub.id));
    expect(initial.status).toBe(200);
    expect(initial.body).toMatchObject({
      type: DEFAULT_TYPE,
      previewPubTypeText: null,
      previewTitleText: null,
      previewBylineText: null,
      previewFigureUrl: null,
    });

    const put = await owner.put(preview(pub.id)).send({
      previewPubTypeText: "Resource",
      previewBylineText: "Arcadia Science",
    });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject({
      type: DEFAULT_TYPE,
      previewPubTypeText: "Resource",
      previewTitleText: null,
      previewBylineText: "Arcadia Science",
    });

    const replaced = await owner
      .put(`/api/v1/publications/p/preview-settings-pub/preview-image`)
      .send({ type: DEFAULT_TYPE, previewTitleText: "A shorter title" });
    expect(replaced.status).toBe(200);
    expect(replaced.body).toMatchObject({
      previewPubTypeText: null,
      previewTitleText: "A shorter title",
      previewBylineText: null,
    });

    const read = await api().get(
      `/api/v1/publications/preview-settings-pub/preview-image`
    );
    expect(read.body).toEqual(replaced.body);
  });

  it("keep an empty label or byline, which turns off the default", async () => {
    const { owner, pub } = await seedOwnedPublication(
      "PUBLISHED",
      "preview-empty-byline-pub"
    );
    const empty = {
      previewPubTypeText: "",
      previewTitleText: null,
      previewBylineText: "",
      previewFigureUrl: null,
    };

    const put = await owner.put(preview(pub.id)).send({
      previewPubTypeText: "",
      previewTitleText: "",
      previewBylineText: "",
      previewFigureUrl: "",
    });
    expect(put.status).toBe(200);
    expect(put.body).toMatchObject(empty);

    const read = await api().get(preview(pub.id));
    expect(read.body).toMatchObject(empty);
  });

  it("are only changed by the publication's editors", async () => {
    const { pub } = await seedOwnedPublication("PUBLISHED", "preview-auth-pub");
    const { client: stranger } = await registerUserWithId(
      makeUser("previewstranger")
    );

    const anonymous = await api()
      .put(preview(pub.id))
      .send({ previewTitleText: "Nope" });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body).toEqual(UNAUTHENTICATED);

    const forbidden = await stranger
      .put(preview(pub.id))
      .send({ previewTitleText: "Nope" });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toEqual(PERMISSION_DENIED);
  });

  it("of a draft are private", async () => {
    const { owner, pub } = await seedOwnedPublication(
      "DRAFT",
      "preview-draft-pub"
    );

    const anonymous = await api().get(preview(pub.id));
    expect(anonymous.status).toBe(403);

    const own = await owner.get(preview(pub.id));
    expect(own.status).toBe(200);
    expect(own.body.links).toEqual([
      { rel: "self", href: expect.stringContaining(preview(pub.id)) },
    ]);
  });

  it("reject fields that are too long, unknown types, and outside images", async () => {
    const { owner, pub } = await seedOwnedPublication(
      "PUBLISHED",
      "preview-invalid-pub"
    );

    expectValidationError(
      await owner
        .put(preview(pub.id))
        .send({ previewTitleText: "x".repeat(256) })
    );
    expectValidationError(
      await owner.put(preview(pub.id)).send({ type: "org.thestacks.other/v1" })
    );

    const outside = await owner
      .put(preview(pub.id))
      .send({ previewFigureUrl: "https://example.com/figure.png" });
    expect(outside.status).toBe(400);
    expect(outside.body.errors).toHaveProperty("previewFigureUrl");

    const missing = await owner
      .put(preview(pub.id))
      .send({ previewFigureUrl: "/api/v1/files/no-such-figure.png" });
    expect(missing.status).toBe(400);
    expect(missing.body.errors).toHaveProperty("previewFigureUrl");
  });
});

describe("social preview figure", () => {
  it("is accepted when it's one of the publication's media assets", async () => {
    const { owner, user, userId, pub } = await seedOwnedPublication(
      "PUBLISHED",
      "preview-figure-pub"
    );
    await seedSiteAdmin(userId);
    await owner.login(user.username, user.password);
    const uploaded = await owner
      .post(`/api/v1/publications/id/${pub.id}/draft/media-assets`)
      .attach("file", fixtureBytes("pixel.png"), "figure.png");
    expect(uploaded.status).toBe(200);

    const put = await owner
      .put(preview(pub.id))
      .send({ previewFigureUrl: uploaded.body.url });
    expect(put.status).toBe(200);
    expect(put.body.previewFigureUrl).toBe(uploaded.body.url);
    expect((await api().get(preview(pub.id))).body.previewFigureUrl).toBe(
      uploaded.body.url
    );
  });

  it("is stored as an absolute URL when given as a relative files path", async () => {
    const { owner, userIds, pub } = await seedOwnedPublication(
      "PUBLISHED",
      "preview-relative-figure-pub"
    );
    const { orgIdInt } = await seedOrg("Preview Org", "preview-org");
    await seedOrgMember(orgIdInt, userIds, "ADMIN");
    const avatar = await owner
      .put("/api/v1/orgs/preview-org/avatar")
      .attach("avatar", fixtureBytes("pixel.png"), "avatar.png");
    expect(avatar.status).toBe(200);
    const relativeUrl: string = avatar.body.avatarUrl;
    expect(relativeUrl).toMatch(/^\/api\/v1\/files\//);

    const put = await owner
      .put(preview(pub.id))
      .send({ previewFigureUrl: relativeUrl });
    expect(put.status).toBe(200);
    expect(put.body.previewFigureUrl).toMatch(
      new RegExp(`^https?://[^/]+${relativeUrl}$`)
    );
    expect((await api().get(preview(pub.id))).body.previewFigureUrl).toBe(
      put.body.previewFigureUrl
    );
  });
});

describe("social preview of a removed publication", () => {
  it("is not found", async () => {
    const { owner, pub } = await seedOwnedPublication(
      "DELETED",
      "preview-deleted-pub"
    );
    expect((await api().get(preview(pub.id))).status).toBe(404);
    expect(
      (await owner.put(preview(pub.id)).send({ previewTitleText: "Gone" }))
        .status
    ).toBe(404);
  });
});
