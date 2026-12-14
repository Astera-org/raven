import { describe, expect, it } from "vitest";
import {
  execute,
  failDataciteDelete,
  getDataciteMockCalls,
  query,
  registerUserWithId,
  resetDataciteMock,
  seedDoiMintingOrg,
  seedOrgMember,
  seedSiteAdmin,
  type DataciteMockCall,
} from "./helpers.js";

async function createMintingPublication(slug: string) {
  const { client, user, userId, userIds } = await registerUserWithId();
  await seedSiteAdmin(userId);
  await client.login(user.username, user.password);

  const createResp = await client.post("/api/v1/publications").send({
    slug,
    title: "Delete Test Publication",
    abstract: "Abstract text.",
    body: "Body text.",
  });
  expect(createResp.status).toBe(201);
  const publicationId: string = createResp.body.publicationId;

  const { orgId, orgIdInt } = await seedDoiMintingOrg(
    "Delete Test Org",
    `${slug}-org`
  );
  await seedOrgMember(orgIdInt, userIds);
  const patchResp = await client
    .patch(`/api/v1/publications/id/${publicationId}/draft`)
    .send({
      orgs: [{ orgId }],
      contributors: [
        {
          userId: user.id,
          roles: ["author"],
          inByline: true,
          affiliations: [],
        },
      ],
    });
  expect(patchResp.status).toBe(200);

  return { client, publicationId };
}

function doisWithEvent(calls: DataciteMockCall[], event: string) {
  return calls
    .filter(
      (call) =>
        call.method === "PUT" &&
        call.body?.data?.attributes?.["event"] === event
    )
    .map((call) => call.doi);
}

describe("DELETE /api/v1/publications/id/:id", () => {
  it("permanently removes a never-published publication and its draft DOIs", async () => {
    const slug = "never-published-pub";
    const { client, publicationId } = await createMintingPublication(slug);

    const doiResp = await client.post(
      `/api/v1/publications/id/${publicationId}/doi`
    );
    expect(doiResp.status).toBe(200);
    const draftDois = [doiResp.body.doi, doiResp.body.versionDoi].filter(
      Boolean
    );
    expect(draftDois.length).toBeGreaterThan(0);

    await resetDataciteMock();
    const deleteResp = await client.delete(
      `/api/v1/publications/id/${publicationId}`
    );
    expect(deleteResp.status).toBe(204);

    expect(
      await query(`SELECT 1 FROM publications WHERE id = '${publicationId}'`)
    ).toHaveLength(0);
    expect(
      await query(
        `SELECT 1 FROM versions WHERE publication_id = '${publicationId}'`
      )
    ).toHaveLength(0);

    const deletes = (await getDataciteMockCalls()).filter(
      (call) => call.method === "DELETE"
    );
    expect(deletes.map((call) => call.doi).sort()).toEqual(draftDois.sort());
    expect(deletes.every((call) => call.status === 204)).toBe(true);

    // The slug is free again.
    const recreateResp = await client.post("/api/v1/publications").send({
      slug,
      title: "Reused Slug",
      abstract: "Abstract text.",
      body: "Body text.",
    });
    expect(recreateResp.status).toBe(201);
  });

  it("still deletes a never-published publication when DataCite fails, trying every DOI", async () => {
    const slug = "datacite-failure-pub";
    const { client, publicationId } = await createMintingPublication(slug);

    const doiResp = await client.post(
      `/api/v1/publications/id/${publicationId}/doi`
    );
    expect(doiResp.status).toBe(200);
    const conceptDoi: string = doiResp.body.doi;
    const versionDoi: string = doiResp.body.versionDoi;
    expect(conceptDoi).toBeTruthy();
    expect(versionDoi).toBeTruthy();

    await resetDataciteMock();
    await failDataciteDelete(conceptDoi);
    const deleteResp = await client.delete(
      `/api/v1/publications/id/${publicationId}`
    );
    expect(deleteResp.status).toBe(204);
    expect(
      (await getDataciteMockCalls()).map((call) => [call.doi, call.status])
    ).toEqual([
      [conceptDoi, 500],
      [versionDoi, 204],
    ]);
    expect(
      await query(`SELECT 1 FROM publications WHERE id = '${publicationId}'`)
    ).toHaveLength(0);
  });

  it("hides a deleted publication's DOIs, and republishing makes them findable again", async () => {
    const slug = "published-then-deleted";
    const { client, publicationId } = await createMintingPublication(slug);

    const v1Publish = await client.post(
      `/api/v1/publications/id/${publicationId}/versions`
    );
    expect(v1Publish.status).toBe(201);
    const canonicalDoi: string = v1Publish.body.doi;
    const v1VersionDoi: string = v1Publish.body.versionDoi;
    expect(canonicalDoi).toBeTruthy();
    expect(v1VersionDoi).toBeTruthy();

    // Deleting a published publication keeps it, but hides its DOIs.
    await resetDataciteMock();
    const deleteResp = await client.delete(
      `/api/v1/publications/id/${publicationId}`
    );
    expect(deleteResp.status).toBe(204);
    const [deleted] = await query<{ state: string }>(
      `SELECT state FROM publications WHERE id = '${publicationId}'`
    );
    expect(deleted?.state).toBe("DELETED");
    const deleteCalls = await getDataciteMockCalls();
    expect(doisWithEvent(deleteCalls, "hide")).toEqual([
      canonicalDoi,
      v1VersionDoi,
    ]);
    expect((await client.get(`/api/v1/publications/p/${slug}`)).status).toBe(
      200
    );

    // Publishing a new version brings it back and makes its DOIs findable.
    const draftResp = await client.post(
      `/api/v1/publications/id/${publicationId}/draft`
    );
    expect(draftResp.status).toBe(201);
    await resetDataciteMock();
    const v2Publish = await client
      .post(`/api/v1/publications/id/${publicationId}/versions`)
      .send({ note: "Back again." });
    expect(v2Publish.status).toBe(201);
    expect(v2Publish.body.versionNumber).toBe(2);
    const [republished] = await query<{ state: string }>(
      `SELECT state FROM publications WHERE id = '${publicationId}'`
    );
    expect(republished?.state).toBe("PUBLISHED");

    const publishCalls = await getDataciteMockCalls();
    const madeFindable = doisWithEvent(publishCalls, "publish");
    expect(madeFindable).toEqual(
      expect.arrayContaining([canonicalDoi, v1VersionDoi])
    );
    expect(doisWithEvent(publishCalls, "hide")).toHaveLength(0);
  });

  it("is a no-op for an already-deleted publication", async () => {
    const { client, publicationId } =
      await createMintingPublication("deleted-twice-pub");
    expect(
      (await client.post(`/api/v1/publications/id/${publicationId}/versions`))
        .status
    ).toBe(201);
    expect(
      (await client.delete(`/api/v1/publications/id/${publicationId}`)).status
    ).toBe(204);

    await resetDataciteMock();
    expect(
      (await client.delete(`/api/v1/publications/id/${publicationId}`)).status
    ).toBe(204);
    expect(await getDataciteMockCalls()).toHaveLength(0);
  });
});

async function versionRows(publicationId: string) {
  return query<{ id: string; version_number: number; state: string }>(
    `SELECT id, version_number, state FROM versions WHERE publication_id = '${publicationId}' ORDER BY version_number`
  );
}

async function publishV1AndOpenDraft(slug: string) {
  const { client, publicationId } = await createMintingPublication(slug);
  const v1Publish = await client.post(
    `/api/v1/publications/id/${publicationId}/versions`
  );
  expect(v1Publish.status).toBe(201);
  const draftUrl = `/api/v1/publications/id/${publicationId}/draft`;
  const draftResp = await client.post(draftUrl);
  expect(draftResp.status).toBe(201);
  return {
    client,
    publicationId,
    draftUrl,
    canonicalDoi: v1Publish.body.doi as string,
    v1VersionDoi: v1Publish.body.versionDoi as string,
    draftId: draftResp.body.versionId as string,
  };
}

describe("DELETE /api/v1/publications/id/:id/draft", () => {
  it("removes a never-published publication with its DOIs", async () => {
    const { client, publicationId } = await createMintingPublication(
      "discarded-only-draft-pub"
    );
    const doiResp = await client.post(
      `/api/v1/publications/id/${publicationId}/doi`
    );
    expect(doiResp.status).toBe(200);
    const draftDois = [doiResp.body.doi, doiResp.body.versionDoi];

    await resetDataciteMock();
    expect(
      (await client.delete(`/api/v1/publications/id/${publicationId}/draft`))
        .status
    ).toBe(204);

    expect(
      await query(`SELECT 1 FROM publications WHERE id = '${publicationId}'`)
    ).toHaveLength(0);
    expect(await versionRows(publicationId)).toHaveLength(0);
    const deletes = (await getDataciteMockCalls()).filter(
      (call) => call.method === "DELETE"
    );
    expect(deletes.map((call) => call.doi).sort()).toEqual(draftDois.sort());
  });

  it("removes only a later draft and its DOI, and frees its version number", async () => {
    const { client, publicationId, draftUrl, canonicalDoi, v1VersionDoi } =
      await publishV1AndOpenDraft("discarded-later-draft-pub");
    const doiResp = await client.post(
      `/api/v1/publications/id/${publicationId}/doi`
    );
    expect(doiResp.status).toBe(200);
    const draftDoi: string = doiResp.body.versionDoi;
    expect(draftDoi).toBeTruthy();
    expect(draftDoi).not.toBe(v1VersionDoi);

    await resetDataciteMock();
    expect((await client.delete(draftUrl)).status).toBe(204);

    expect(await versionRows(publicationId)).toEqual([
      expect.objectContaining({ version_number: 1, state: "PUBLISHED" }),
    ]);
    const [publication] = await query<{ state: string; doi: string }>(
      `SELECT state, doi FROM publications WHERE id = '${publicationId}'`
    );
    expect(publication).toEqual({ state: "PUBLISHED", doi: canonicalDoi });
    expect(
      (await getDataciteMockCalls())
        .filter((call) => call.method === "DELETE")
        .map((call) => call.doi)
    ).toEqual([draftDoi]);

    expect((await client.post(draftUrl)).status).toBe(201);
    expect(
      (await versionRows(publicationId)).map((v) => v.version_number)
    ).toEqual([1, 2]);
  });

  it("soft-deletes the draft's media assets that no other version uses", async () => {
    const { client, publicationId, draftUrl, draftId } =
      await publishV1AndOpenDraft("discarded-draft-media-pub");
    const [v1] = await versionRows(publicationId);
    const shared = "01JZZTESTASSETSHARED000000";
    const draftOnly = "01JZZTESTASSETDRAFTONLY000";
    for (const id of [shared, draftOnly]) {
      await execute(
        `INSERT INTO media_assets (id, storage_key, sha256, byte_size, mime_type, kind, origin_url, public_url, status) VALUES ('${id}', 'publications/${publicationId}/media_${id}', '${"0".repeat(64)}', 1, 'image/png', 'image', 'x', 'x', 'ready')`
      );
    }
    await execute(
      `INSERT INTO version_media_asset_map (version_id, media_asset_id) VALUES ('${v1!.id}', '${shared}'), ('${draftId}', '${shared}'), ('${draftId}', '${draftOnly}')`
    );

    expect((await client.delete(draftUrl)).status).toBe(204);

    const assets = await query<{ id: string; deleted: number }>(
      `SELECT id, deleted_at IS NOT NULL AS deleted FROM media_assets WHERE id IN ('${shared}', '${draftOnly}') ORDER BY id`
    );
    expect(assets).toEqual([
      { id: draftOnly, deleted: 1 },
      { id: shared, deleted: 0 },
    ]);
  });

  it("returns 404 when there's no draft", async () => {
    const { client, publicationId, draftUrl } = await publishV1AndOpenDraft(
      "no-draft-to-delete-pub"
    );
    expect((await client.delete(draftUrl)).status).toBe(204);

    const resp = await client.delete(draftUrl);
    expect(resp.status).toBe(404);
    expect(resp.body).toEqual({
      type: "application_error",
      errors: { draft: { message: "No draft found" } },
    });
    expect(await versionRows(publicationId)).toHaveLength(1);
  });
});
