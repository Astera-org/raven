import { escape } from "mysql2";
import { describe, expect, it } from "vitest";
import {
  execute,
  expectValidationError,
  linkOrg,
  loggedInUser,
  PERMISSION_DENIED,
  registerUserWithId,
  seedOrg,
  seedOrgMember,
  seedPublication,
  TestApiClient,
  UNAUTHENTICATED,
} from "./helpers.js";

/** Every read that returns a publication, for `slug` and `id`. */
function readRoutes(slug: string, id: string): string[] {
  return [
    `/api/v1/publications/p/${slug}`,
    `/api/v1/publications/id/${id}`,
    `/api/v1/publications/p/${slug}/versions/v1`,
    `/api/v1/publications/id/${id}/versions/v1`,
  ];
}

/** Each read, negotiated and with an explicit `.json` suffix. */
function jsonReadPaths(slug: string, id: string): string[] {
  return readRoutes(slug, id).flatMap((path) => [path, `${path}.json`]);
}

function expectMarkdown(
  resp: { status: number; headers: Record<string, string> },
  path: string
): void {
  expect(resp.status, path).toBe(200);
  expect(resp.headers["content-type"], path).toMatch(/^text\/markdown/);
}

/** The `Vary` field names, which CORS can add to as well. */
function varyFields(resp: { headers: Record<string, string> }): string[] {
  return (resp.headers["vary"] ?? "")
    .split(",")
    .map((field) => field.trim())
    .filter(Boolean);
}

async function seedPublishedOrgPublication(slug: string) {
  const { client: owner, userId } = await registerUserWithId();
  const pub = await seedPublication({
    slug,
    ownerId: userId,
    state: "PUBLISHED",
  });
  const org = await seedOrg();
  await linkOrg(org, pub);

  const orgAdmin = await loggedInUser("orgadmin");
  await seedOrgMember(org.orgIdInt, orgAdmin.userIds, "ADMIN");
  const orgMember = await loggedInUser("orgmember");
  await seedOrgMember(org.orgIdInt, orgMember.userIds);
  const reader = await loggedInUser("reader");

  return {
    pub,
    owner,
    callers: [
      { caller: "owner", client: owner, canEdit: true },
      { caller: "org admin", client: orgAdmin.client, canEdit: true },
      { caller: "org member", client: orgMember.client, canEdit: false },
      { caller: "reader", client: reader.client, canEdit: false },
    ],
  };
}

describe("canEdit on publication reads", () => {
  it("is true for the owner and an org admin, and false for other signed-in readers", async () => {
    const { pub, callers } = await seedPublishedOrgPublication("can-edit-pub");

    for (const { caller, client, canEdit } of callers) {
      for (const path of jsonReadPaths("can-edit-pub", pub.id)) {
        const resp = await client.get(path);
        expect(resp.status, `${caller} ${path}`).toBe(200);
        expect(resp.body.canEdit, `${caller} ${path}`).toBe(canEdit);
        expect(resp.body.publication).not.toHaveProperty("canEdit");
      }
    }
  });

  it("is omitted without a session", async () => {
    const { pub } = await seedPublishedOrgPublication("no-session-pub");
    const anonymous = new TestApiClient();

    for (const path of jsonReadPaths("no-session-pub", pub.id)) {
      const resp = await anonymous.get(path);
      expect(resp.status, path).toBe(200);
      expect(resp.body, path).not.toHaveProperty("canEdit");
      expect(resp.body.publication, path).not.toHaveProperty("canEdit");
    }
  });

  it("varies JSON by the session cookie and bearer token, and Markdown only by Accept", async () => {
    const { pub } = await seedPublishedOrgPublication("vary-pub");
    const anonymous = new TestApiClient();

    for (const path of readRoutes("vary-pub", pub.id)) {
      const negotiated = await anonymous.get(path);
      expect(negotiated.status, path).toBe(200);
      expect(varyFields(negotiated), path).toEqual(
        expect.arrayContaining(["Accept", "Cookie", "Authorization"])
      );

      const json = await anonymous.get(`${path}.json`);
      expect(json.status, path).toBe(200);
      expect(varyFields(json), path).toEqual(
        expect.arrayContaining(["Cookie", "Authorization"])
      );
      expect(varyFields(json), path).not.toContain("Accept");

      const negotiatedMarkdown = await anonymous
        .get(path)
        .set("Accept", "text/markdown");
      expectMarkdown(negotiatedMarkdown, path);
      expect(negotiatedMarkdown.text, path).not.toContain('"canEdit"');
      expect(varyFields(negotiatedMarkdown), path).toContain("Accept");
      expect(varyFields(negotiatedMarkdown), path).not.toContain("Cookie");
      expect(varyFields(negotiatedMarkdown), path).not.toContain(
        "Authorization"
      );

      const markdown = await anonymous.get(`${path}.md`);
      expectMarkdown(markdown, `${path}.md`);
      expect(varyFields(markdown), path).not.toContain("Accept");
      expect(varyFields(markdown), path).not.toContain("Cookie");
      expect(varyFields(markdown), path).not.toContain("Authorization");
    }
  });
});

describe("format precedence on publication reads", () => {
  it("lets an explicit suffix win over a conflicting Accept header", async () => {
    const { pub, owner } = await seedPublishedOrgPublication("suffix-wins");

    for (const path of readRoutes("suffix-wins", pub.id)) {
      const json = await owner
        .get(`${path}.json`)
        .set("Accept", "text/markdown");
      expect(json.status, path).toBe(200);
      expect(json.headers["content-type"], path).toMatch(/^application\/json/);
      expect(json.body.canEdit, path).toBe(true);
      expect(json.body.publication.slug, path).toBe("suffix-wins");

      const markdown = await owner
        .get(`${path}.md`)
        .set("Accept", "application/json");
      expectMarkdown(markdown, `${path}.md`);
    }
  });
});

describe("GET /api/v1/publications/p/{slug} slug validation", () => {
  it("rejects a suffix other than .md or .json", async () => {
    const { userId } = await registerUserWithId();
    await seedPublication({
      slug: "suffix-pub",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const anonymous = new TestApiClient();

    for (const slug of [
      "suffix-pub.txt",
      "suffix-pub.MD",
      "suffix-pub.md.json",
      "suffix-pub.",
      "suffix_pub",
    ]) {
      const resp = await anonymous.get(`/api/v1/publications/p/${slug}`);
      expectValidationError(resp);
      expect(resp.body.errors, slug).toEqual([
        expect.objectContaining({ path: ["slug"] }),
      ]);
    }
  });

  it("finds a v0-era slug in any case, shorter than 12 characters and with double hyphens", async () => {
    const { userId } = await registerUserWithId();
    await seedPublication({
      slug: "ab--c",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const anonymous = new TestApiClient();

    for (const slug of ["ab--c", "AB--C", "Ab--c.json"]) {
      const resp = await anonymous.get(`/api/v1/publications/p/${slug}`);
      expect(resp.status, slug).toBe(200);
      expect(resp.body.publication.slug, slug).toBe("ab--c");
    }

    expectMarkdown(
      await anonymous.get("/api/v1/publications/p/AB--C.md"),
      "AB--C.md"
    );
  });
});

describe("GET /api/v1/publications/{idOrSlug}/draft", () => {
  const draftPath = (idOrSlug: string) =>
    `/api/v1/publications/${idOrSlug}/draft`;
  const deprecatedPath = (id: string) => `/api/v1/publications/id/${id}/draft`;
  const anonymous = new TestApiClient();

  it("serves a never-published draft by canonical, lowercase or hyphenated ID and by slug, as the deprecated ID route does", async () => {
    const { client: owner, userId } = await registerUserWithId();
    const pub = await seedPublication({ slug: "unpublished", ownerId: userId });
    await execute(
      `INSERT INTO publication_tags (publication_id_int, publication_id, tag) VALUES (${pub.intId}, ${escape(pub.id)}, 'cells')`
    );
    const deprecated = await owner.get(deprecatedPath(pub.id));
    expect(deprecated.status).toBe(200);
    expect(deprecated.body.publication).toEqual(
      expect.objectContaining({ id: pub.id, versionState: "DRAFT" })
    );
    expect(deprecated.headers["etag"]).toMatch(/^".+"$/);

    const hyphenated = `${pub.id.slice(0, 10)}-${pub.id.slice(10)}`;
    for (const key of [
      pub.id,
      pub.id.toLowerCase(),
      hyphenated,
      "unpublished",
    ]) {
      const resp = await owner.get(draftPath(key));
      expect(resp.status, key).toBe(200);
      expect(resp.body, key).toEqual(deprecated.body);
      expect(resp.headers["etag"], key).toBe(deprecated.headers["etag"]);
      expect(resp.body.publication.tags, key).toEqual(["cells"]);
      expect(resp.headers["cache-control"], key).toBe("private, no-cache");
    }

    await execute(
      `UPDATE publication_tags SET tag = 'genes' WHERE publication_id = ${escape(pub.id)}`
    );
    const retagged = await owner.get(draftPath(pub.id));
    expect(retagged.status).toBe(200);
    expect(retagged.body.publication.tags).toEqual(["genes"]);
    expect(retagged.headers["etag"]).toMatch(/^".+"$/);
    expect(retagged.headers["etag"]).not.toBe(deprecated.headers["etag"]);
  });

  it("serves a published publication's new draft by ID and by slug, not its published version", async () => {
    const { client: owner, userId } = await registerUserWithId();
    const pub = await seedPublication({
      slug: "has-draft",
      ownerId: userId,
      state: "PUBLISHED",
    });
    expect((await owner.post(deprecatedPath(pub.id))).status).toBe(201);
    const deprecated = await owner.get(deprecatedPath(pub.id));

    for (const key of [pub.id, "has-draft"]) {
      const resp = await owner.get(draftPath(key));
      expect(resp.status, key).toBe(200);
      expect(resp.body, key).toEqual(deprecated.body);
      expect(resp.body.publication, key).toEqual(
        expect.objectContaining({ versionNumber: 2, versionState: "DRAFT" })
      );
    }
  });

  it("returns 404 for a published publication without a draft", async () => {
    const { client: owner, userId } = await registerUserWithId();
    const pub = await seedPublication({
      slug: "no-draft",
      ownerId: userId,
      state: "PUBLISHED",
    });

    for (const key of [pub.id, "no-draft"]) {
      const resp = await owner.get(draftPath(key));
      expect(resp.status, key).toBe(404);
      expect(resp.body, key).toEqual({
        type: "application_error",
        errors: { draft: { message: "No draft found" } },
      });
    }
  });

  it("returns 404 for an unknown ID or slug", async () => {
    const { client } = await registerUserWithId();

    for (const key of ["01ARZ3NDEKTSV4RRFFQ69G5FAV", "no-such-pub"]) {
      const resp = await client.get(draftPath(key));
      expect(resp.status, key).toBe(404);
      expect(resp.body, key).toEqual({
        type: "application_error",
        errors: { publication: { message: "Publication not found" } },
      });
    }
  });

  it("lets org viewers see the draft with canEdit true for the owner and an org admin, false for an org member, and forbids an unrelated reader", async () => {
    const { pub, owner, callers } =
      await seedPublishedOrgPublication("org-draft");
    expect((await owner.post(deprecatedPath(pub.id))).status).toBe(201);

    for (const { caller, client, canEdit } of callers) {
      for (const path of [
        draftPath(pub.id),
        draftPath("org-draft"),
        deprecatedPath(pub.id),
      ]) {
        const resp = await client.get(path);
        const label = `${caller} ${path}`;
        if (caller === "reader") {
          expect(resp.status, label).toBe(403);
          expect(resp.body, label).toEqual(PERMISSION_DENIED);
          continue;
        }
        expect(resp.status, label).toBe(200);
        expect(resp.body.canEdit, label).toBe(canEdit);
        expect(varyFields(resp), label).toEqual(
          expect.arrayContaining(["Accept", "Cookie", "Authorization"])
        );
      }
    }
  });

  it("requires authentication", async () => {
    const { userId } = await registerUserWithId();
    const pub = await seedPublication({ slug: "anon-draft", ownerId: userId });

    for (const key of [pub.id, "anon-draft"]) {
      const resp = await anonymous.get(draftPath(key));
      expect(resp.status, key).toBe(401);
      expect(resp.body, key).toEqual(UNAUTHENTICATED);
    }
  });

  it("includes contributor usernames on the draft but never on the public read", async () => {
    const { client: owner, user, userId } = await registerUserWithId();
    await seedPublication({ slug: "draft-contribs", ownerId: userId });
    await seedPublication({
      slug: "public-contribs",
      ownerId: userId,
      state: "PUBLISHED",
    });

    const draft = await owner.get(draftPath("draft-contribs"));
    expect(draft.status).toBe(200);
    expect(draft.body.publication.contributors).toEqual([
      expect.objectContaining({ username: user.username }),
    ]);
    const [draftContributor] = draft.body.publication.contributors;
    expect(draftContributor).not.toHaveProperty("email");

    const publicRead = await anonymous.get(
      "/api/v1/publications/p/public-contribs"
    );
    expect(publicRead.status).toBe(200);
    expect(publicRead.body.publication.contributors).toHaveLength(1);
    const [publicContributor] = publicRead.body.publication.contributors;
    expect(publicContributor).not.toHaveProperty("username");
    expect(publicContributor).not.toHaveProperty("email");
    expect(publicRead.text).not.toContain("@example.com");
  });

  it("keeps the deprecated ID route's ULID validation", async () => {
    const { client } = await registerUserWithId();

    expectValidationError(await client.get(deprecatedPath("not-a-ulid")));
  });

  it("leaves GET /p/{slug} and GET /id/{id} to the routes registered before it", async () => {
    const { userId } = await registerUserWithId();
    await seedPublication({
      slug: "draft",
      ownerId: userId,
      state: "PUBLISHED",
    });

    const bySlug = await anonymous.get("/api/v1/publications/p/draft");
    expect(bySlug.status).toBe(200);
    expect(bySlug.body.publication.slug).toBe("draft");
    // `GET /id/{id}` finds no publication with ID "draft"; the draft route
    // would instead ask an anonymous caller to sign in.
    const byId = await anonymous.get("/api/v1/publications/id/draft");
    expect(byId.status).toBe(404);
    expect(byId.body).toEqual({
      type: "application_error",
      errors: { publication: { message: "Publication not found" } },
    });
  });
});
