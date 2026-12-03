import { describe, expect, it } from "vitest";
import {
  expectValidationError,
  linkOrg,
  loggedInUser,
  registerUserWithId,
  seedOrg,
  seedOrgMember,
  seedPublication,
  TestApiClient,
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
