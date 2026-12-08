import { describe, expect, it } from "vitest";
import {
  execute,
  expectValidationError,
  loggedInUser,
  PERMISSION_DENIED,
  query,
  registerUserWithId,
  seedPublication,
  TestApiClient,
  UNAUTHENTICATED,
} from "./helpers.js";

const REVIEW = "org.thestacks.review";

async function seedPublishedPublication(slug = "sidecar-pub") {
  const { client: owner, userId } = await registerUserWithId();
  const pub = await seedPublication({
    slug,
    ownerId: userId,
    state: "PUBLISHED",
  });
  return { owner, userId, pub, base: `/api/v1/publications/id/${pub.id}` };
}

async function addPublishedVersion(pubIntId: number, versionNumber: number) {
  await execute(
    `INSERT INTO versions (publication_id_int, version_number, title, state) VALUES (${pubIntId}, ${versionNumber}, 'Later version', 'PUBLISHED')`
  );
}

async function postSidecar(
  client: TestApiClient,
  base: string,
  body: object,
  version = "v1"
) {
  return client.post(`${base}/versions/${version}/sidecars`).send(body);
}

describe("version sidecars", () => {
  it("creates, reads, updates, and deletes a sidecar", async () => {
    const { owner, pub, base } = await seedPublishedPublication();

    const created = await postSidecar(owner, base, {
      type: REVIEW,
      data: { verdict: "accept" },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      type: REVIEW,
      versionNumber: 1,
      data: { verdict: "accept" },
    });
    const sidecarId: string = created.body.id;
    expect(created.headers["location"]).toBe(
      `/api/v1/publications/id/${pub.id}/sidecars/${sidecarId}`
    );

    const read = await owner.get(`${base}/sidecars/${sidecarId}`);
    expect(read.status).toBe(200);
    expect(read.body).toEqual(created.body);

    const patched = await owner
      .patch(`${base}/sidecars/${sidecarId}`)
      .send({ data: { score: 3 } });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ type: REVIEW, data: { score: 3 } });

    const retyped = await owner
      .patch(`${base}/sidecars/${sidecarId}`)
      .send({ type: `${REVIEW}/v2` });
    expect(retyped.status).toBe(200);
    expect(retyped.body).toMatchObject({
      type: `${REVIEW}/v2`,
      data: { score: 3 },
    });

    const deleted = await owner.delete(`${base}/sidecars/${sidecarId}`);
    expect(deleted.status).toBe(204);
    expect((await owner.get(`${base}/sidecars/${sidecarId}`)).status).toBe(404);
  });

  it("round-trips any non-null JSON value as data", async () => {
    const { owner, base } = await seedPublishedPublication();

    for (const data of ["text", 42, false, [1, "two"], { nested: { a: [] } }]) {
      const created = await postSidecar(owner, base, { type: REVIEW, data });
      expect(created.status, JSON.stringify(data)).toBe(201);
      const read = await owner.get(`${base}/sidecars/${created.body.id}`);
      expect(read.body.data, JSON.stringify(data)).toEqual(data);
    }
  });

  it("lists summaries without data, with several sidecars of one type on a version", async () => {
    const { owner, pub, base } = await seedPublishedPublication();
    await addPublishedVersion(pub.intId, 2);

    for (const [version, type] of [
      ["v1", REVIEW],
      ["v1", REVIEW],
      ["v1", "org.thestacks.banner"],
      ["v2", REVIEW],
    ] as const) {
      const resp = await postSidecar(owner, base, { type, data: {} }, version);
      expect(resp.status).toBe(201);
    }

    const all = await owner.get(`${base}/sidecars`);
    expect(all.status).toBe(200);
    expect(all.body.pagination).toEqual({ total: 4, page: 1, perPage: 20 });
    expect(
      all.body.items.map(
        (item: { versionNumber: number }) => item.versionNumber
      )
    ).toEqual([1, 1, 1, 2]);
    for (const item of all.body.items) {
      expect(Object.keys(item).sort()).toEqual([
        "createdAt",
        "id",
        "type",
        "updatedAt",
        "versionNumber",
      ]);
    }

    const reviews = await owner.get(`${base}/sidecars?type=${REVIEW}`);
    expect(reviews.body.pagination.total).toBe(3);

    const paged = await owner.get(`${base}/sidecars?perPage=2&page=2`);
    expect(paged.body.items).toHaveLength(2);
    expect(paged.body.pagination).toEqual({ total: 4, page: 2, perPage: 2 });

    const v1 = await owner.get(`${base}/versions/v1/sidecars`);
    expect(v1.status).toBe(200);
    expect(v1.body.pagination.total).toBe(3);

    const v1Reviews = await owner.get(
      `${base}/versions/v1/sidecars?type=${REVIEW}`
    );
    expect(v1Reviews.body.pagination.total).toBe(2);
  });

  it("accepts namespaced types and rejects others", async () => {
    const { owner, base } = await seedPublishedPublication();

    for (const type of [
      "org.thestacks.review",
      "org.thestacks.review/v1",
      "com.example-co.my-thing/2.0_beta",
    ]) {
      const resp = await postSidecar(owner, base, { type, data: {} });
      expect(resp.status, type).toBe(201);
    }

    for (const type of [
      "review",
      "Org.thestacks.review",
      "org.thestacks.review/",
      "org..review",
      ".org.review",
      "org.thestacks review",
      `org.${"a".repeat(255)}`,
    ]) {
      const resp = await postSidecar(owner, base, { type, data: {} });
      expectValidationError(resp);
    }

    expectValidationError(await owner.get(`${base}/sidecars?type=review`));
  });

  it("rejects null, missing, and oversized data", async () => {
    const { owner, base } = await seedPublishedPublication();

    expectValidationError(
      await postSidecar(owner, base, { type: REVIEW, data: null })
    );
    expectValidationError(await postSidecar(owner, base, { type: REVIEW }));
    expectValidationError(
      await postSidecar(owner, base, {
        type: REVIEW,
        data: "x".repeat(1024 * 1024),
      })
    );

    const created = await postSidecar(owner, base, { type: REVIEW, data: {} });
    expectValidationError(
      await owner
        .patch(`${base}/sidecars/${created.body.id}`)
        .send({ data: null })
    );
  });

  it("lets anyone read, and only editors write", async () => {
    const { owner, base } = await seedPublishedPublication();
    const created = await postSidecar(owner, base, { type: REVIEW, data: {} });
    const sidecarPath = `${base}/sidecars/${created.body.id}`;

    const anonymous = new TestApiClient();
    expect((await anonymous.get(`${base}/sidecars`)).status).toBe(200);
    expect((await anonymous.get(`${base}/versions/v1/sidecars`)).status).toBe(
      200
    );
    expect((await anonymous.get(sidecarPath)).status).toBe(200);

    const anonymousPost = await postSidecar(anonymous, base, {
      type: REVIEW,
      data: {},
    });
    expect(anonymousPost.status).toBe(401);
    expect(anonymousPost.body).toEqual(UNAUTHENTICATED);

    const { client: reader } = await loggedInUser("reader");
    const writes = [
      postSidecar(reader, base, { type: REVIEW, data: {} }),
      reader.patch(sidecarPath).send({ data: { a: 1 } }),
      reader.delete(sidecarPath),
    ];
    for (const resp of await Promise.all(writes)) {
      expect(resp.status).toBe(403);
      expect(resp.body).toEqual(PERMISSION_DENIED);
    }
  });

  it("only attaches sidecars to published versions", async () => {
    const { owner, pub, base } = await seedPublishedPublication();
    await execute(
      `INSERT INTO versions (publication_id_int, version_number, title, state) VALUES (${pub.intId}, 2, 'Draft', 'DRAFT')`
    );

    const onDraft = await postSidecar(
      owner,
      base,
      { type: REVIEW, data: {} },
      "v2"
    );
    expect(onDraft.status).toBe(404);
    expect(onDraft.body.errors).toHaveProperty("version");

    const missing = await postSidecar(
      owner,
      base,
      { type: REVIEW, data: {} },
      "v9"
    );
    expect(missing.status).toBe(404);

    expect((await owner.get(`${base}/versions/v2/sidecars`)).status).toBe(404);
  });

  it("does not copy sidecars into a new draft", async () => {
    const { owner, pub, base } = await seedPublishedPublication();
    await postSidecar(owner, base, { type: REVIEW, data: {} });

    const draft = await owner.post(`${base}/draft`);
    expect(draft.status).toBe(201);

    const rows = await query<{ state: string; sidecars: number }>(
      `SELECT v.state, COUNT(s.id) AS sidecars FROM versions v LEFT JOIN version_sidecars s ON s.version_id = v.id WHERE v.publication_id = '${pub.id}' GROUP BY v.id, v.state ORDER BY v.version_number`
    );
    expect(rows).toEqual([
      { state: "PUBLISHED", sidecars: 1 },
      { state: "DRAFT", sidecars: 0 },
    ]);
  });

  it("returns 404 for a sidecar of another publication", async () => {
    const { owner, userId, base } = await seedPublishedPublication("first-pub");
    const created = await postSidecar(owner, base, { type: REVIEW, data: {} });

    const other = await seedPublication({
      slug: "second-pub",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const otherPath = `/api/v1/publications/id/${other.id}/sidecars/${created.body.id}`;

    for (const resp of [
      await owner.get(otherPath),
      await owner.patch(otherPath).send({ data: {} }),
      await owner.delete(otherPath),
    ]) {
      expect(resp.status).toBe(404);
      expect(resp.body.errors).toHaveProperty("sidecar");
    }
    expect(
      (await owner.get(`${base}/sidecars/${created.body.id}`)).status
    ).toBe(200);
  });

  it("lists only the sidecars of the requested publication", async () => {
    const { owner, userId, base } = await seedPublishedPublication("first-pub");
    const first = await postSidecar(owner, base, { type: REVIEW, data: {} });

    const other = await seedPublication({
      slug: "second-pub",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const otherBase = `/api/v1/publications/id/${other.id}`;
    const second = await postSidecar(owner, otherBase, {
      type: REVIEW,
      data: {},
    });

    for (const [path, id] of [
      [`${base}/sidecars`, first.body.id],
      [`${base}/versions/v1/sidecars`, first.body.id],
      [`${otherBase}/sidecars`, second.body.id],
      [`${otherBase}/versions/v1/sidecars`, second.body.id],
    ]) {
      const resp = await owner.get(path);
      expect(resp.status, path).toBe(200);
      expect(
        resp.body.items.map((item: { id: string }) => item.id),
        path
      ).toEqual([id]);
    }
  });

  it("hides the sidecars of a deleted publication without a DOI", async () => {
    const { owner, pub, base } = await seedPublishedPublication();
    const created = await postSidecar(owner, base, { type: REVIEW, data: {} });
    await execute(
      `UPDATE publications SET state = 'DELETED' WHERE id = '${pub.id}'`
    );

    for (const path of [
      `${base}/sidecars`,
      `${base}/versions/v1/sidecars`,
      `${base}/sidecars/${created.body.id}`,
    ]) {
      const resp = await owner.get(path);
      expect(resp.status, path).toBe(404);
      expect(resp.body.errors, path).toHaveProperty("publication");
    }
    expect(
      (await owner.delete(`${base}/sidecars/${created.body.id}`)).status
    ).toBe(404);
  });
});
