/**
 * `GET /api/v1/publications/{idOrSlug}/doi`. DataCite is the mock in
 * docker-compose.test.yml (datacite-mock/server.js), and the backend's
 * DataCite prefix is 10.83972.
 */
import { escape } from "mysql2";
import { beforeEach, describe, expect, it } from "vitest";
import {
  execute,
  expectValidationError,
  getDataciteMockCalls,
  loggedInUser,
  PERMISSION_DENIED,
  resetDataciteMock,
  seedDataciteRecord,
  seedDoiMintingOrg,
  seedOrg,
  seedOrgMember,
  seedPublication,
} from "./helpers.js";

const PREFIX = "10.83972";
const PUBLICATION_NOT_FOUND = {
  type: "application_error",
  errors: { publication: { message: "Publication not found" } },
};

/** A publication owned by a new, logged-in user, who is in its byline. */
async function ownedPublication(
  username: string,
  slug: string,
  { doi, state }: { doi?: string; state?: string } = {}
) {
  const owner = await loggedInUser(username);
  const pub = await seedPublication({ ownerId: owner.userId, slug, state });
  if (doi !== undefined) await setDoi(pub.id, doi);
  return { owner, pub };
}

async function setDoi(publicationId: string, doi: string) {
  await execute(
    `UPDATE publications SET doi = ${escape(doi)} WHERE id = ${escape(publicationId)}`
  );
}

/** Seeds DataCite's record, then clears the calls seeding made. */
async function seedRecord(doi: string, attributes: Record<string, unknown>) {
  await seedDataciteRecord(doi, attributes);
  await resetDataciteMock();
}

function doiPath(idOrSlug: string, query = "") {
  return `/api/v1/publications/${idOrSlug}/doi${query}`;
}

const hyphenated = (id: string) => `${id.slice(0, 10)}-${id.slice(10)}`;

beforeEach(async () => {
  await resetDataciteMock();
});

describe("GET /api/v1/publications/{idOrSlug}/doi", () => {
  it("returns a publication's DOI by id or by slug, without querying DataCite", async () => {
    const { owner, pub } = await ownedPublication(
      "doiinfobasic",
      "doi-info-basic-publication",
      { doi: `${PREFIX}/DOI-INFO-BASIC` }
    );

    for (const idOrSlug of [
      pub.id,
      hyphenated(pub.id).toLowerCase(),
      "doi-info-basic-publication",
    ]) {
      const resp = await owner.client.get(doiPath(idOrSlug));

      expect(resp.status, resp.text).toBe(200);
      expect(resp.body).toEqual({
        type: "publication-doi-info",
        doi: `${PREFIX}/DOI-INFO-BASIC`,
        url: `https://doi.org/${PREFIX}/doi-info-basic`,
        links: [
          {
            rel: "self",
            // The origin comes from the backend's BASE_URL_API, which differs
            // between the Docker and local test setups.
            href: expect.stringMatching(
              new RegExp(`^https?://[^/]+/api/v1/publications/${pub.id}/doi$`)
            ),
          },
        ],
      });
      expect(resp.body).not.toHaveProperty("eligibility");
      expect(resp.body).not.toHaveProperty("datacite");
    }
    expect(await getDataciteMockCalls()).toHaveLength(0);
  });

  it("returns null DOI and URL for a publication without a DOI", async () => {
    const { owner, pub } = await ownedPublication(
      "doiinfonodoi",
      "doi-info-no-doi-publication"
    );

    const resp = await owner.client.get(doiPath(pub.id));

    expect(resp.status, resp.text).toBe(200);
    expect(resp.body).toEqual(
      expect.objectContaining({ doi: null, url: null })
    );
  });

  it.each([
    ["that id", (id: string) => id],
    [
      "that id hyphenated and lowercase",
      (id: string) => hyphenated(id).toLowerCase(),
    ],
  ])(
    "serves the publication whose id matches over one whose slug equals %s",
    async (_label, keyFor) => {
      const { owner, pub: byId } = await ownedPublication(
        "doiinfotiebreak",
        "doi-info-tiebreak-by-id",
        { doi: `${PREFIX}/doi-info-by-id` }
      );
      const bySlug = await seedPublication({
        ownerId: owner.userId,
        slug: "doi-info-tiebreak-by-slug",
      });
      await setDoi(bySlug.id, `${PREFIX}/doi-info-by-slug`);
      const key = keyFor(byId.id);
      await execute(
        `UPDATE publications SET slug = ${escape(key)} WHERE id = ${escape(bySlug.id)}`
      );

      const resp = await owner.client.get(doiPath(key));

      expect(resp.status, resp.text).toBe(200);
      expect(resp.body.doi).toBe(`${PREFIX}/doi-info-by-id`);
    }
  );

  it("doesn't find a removed publication by id or slug, nor an unknown slug", async () => {
    const { owner, pub } = await ownedPublication(
      "doiinforemoved",
      "doi-info-removed-publication",
      { state: "PUBLISHED", doi: `${PREFIX}/doi-info-removed` }
    );
    // Removal only changes the publication's state, not its versions'.
    await execute(
      `UPDATE publications SET state = 'DELETED' WHERE id = ${escape(pub.id)}`
    );

    for (const idOrSlug of [
      pub.id,
      "doi-info-removed-publication",
      "doi-info-no-such-slug",
    ]) {
      const resp = await owner.client.get(doiPath(idOrSlug));

      expect(resp.status, resp.text).toBe(404);
      expect(resp.body).toEqual(PUBLICATION_NOT_FOUND);
    }
  });

  it("forbids a user who can't edit the publication, without querying DataCite", async () => {
    const { pub } = await ownedPublication(
      "doiinfoforbidowner",
      "doi-info-forbidden-publication",
      { doi: `${PREFIX}/doi-info-forbidden` }
    );
    const other = await loggedInUser("doiinfoforbidother");

    const resp = await other.client.get(doiPath(pub.id, "?expand=datacite"));

    expect(resp.status, resp.text).toBe(403);
    expect(resp.body).toEqual(PERMISSION_DENIED);
    expect(await getDataciteMockCalls()).toHaveLength(0);
  });

  it("rejects an unknown expand value", async () => {
    const { owner, pub } = await ownedPublication(
      "doiinfobadexpand",
      "doi-info-bad-expand-publication"
    );

    const resp = await owner.client.get(
      doiPath(pub.id, "?expand=eligibility,versions")
    );

    expectValidationError(resp);
  });

  describe("expand=eligibility", () => {
    it("reports minting with the DataCite prefix for a member of a minting org", async () => {
      const { owner, pub } = await ownedPublication(
        "doiinfominting",
        "doi-info-minting-publication"
      );
      const org = await seedDoiMintingOrg(
        "DOI Info Minting Org",
        "doi-info-minting-org"
      );
      await seedOrgMember(org.orgIdInt, owner.userIds);

      const resp = await owner.client.get(
        doiPath(pub.id, "?expand=eligibility")
      );

      expect(resp.status, resp.text).toBe(200);
      expect(resp.body.eligibility).toEqual({
        minting: true,
        selfMinting: false,
        prefix: PREFIX,
      });
      expect(resp.body).not.toHaveProperty("datacite");
      expect(await getDataciteMockCalls()).toHaveLength(0);
    });

    it("reports no minting, no self-minting and a null prefix without an org", async () => {
      const { owner, pub } = await ownedPublication(
        "doiinfonoorg",
        "doi-info-no-org-publication"
      );

      const resp = await owner.client.get(
        doiPath(pub.id, "?expand=eligibility")
      );

      expect(resp.status, resp.text).toBe(200);
      expect(resp.body.eligibility).toEqual({
        minting: false,
        selfMinting: false,
        prefix: null,
      });
    });

    it("reports self-minting for a member of Arcadia Science", async () => {
      const { owner, pub } = await ownedPublication(
        "doiinfoselfmint",
        "doi-info-self-minting-publication"
      );
      const org = await seedOrg("Arcadia Science", "doi-info-arcadia-science");
      await seedOrgMember(org.orgIdInt, owner.userIds);

      const resp = await owner.client.get(
        doiPath(pub.id, "?expand=eligibility")
      );

      expect(resp.status, resp.text).toBe(200);
      expect(resp.body.eligibility).toEqual({
        minting: false,
        selfMinting: true,
        prefix: null,
      });
    });
  });

  describe("expand=datacite", () => {
    it("passes DataCite's record through alongside a repeated expand", async () => {
      const doi = `${PREFIX}/doi-info-record`;
      const { owner, pub } = await ownedPublication(
        "doiinforecord",
        "doi-info-record-publication",
        { doi }
      );
      await seedRecord(doi, { titles: [{ title: "A Recorded Title" }] });

      const resp = await owner.client.get(
        doiPath(pub.id, "?expand=eligibility&expand=datacite")
      );

      expect(resp.status, resp.text).toBe(200);
      expect(resp.body.datacite).toEqual(
        expect.objectContaining({ titles: [{ title: "A Recorded Title" }] })
      );
      expect(resp.body.eligibility).toEqual({
        minting: false,
        selfMinting: false,
        prefix: null,
      });
      expect(await getDataciteMockCalls()).toEqual([
        expect.objectContaining({ method: "GET", doi, status: 200 }),
      ]);
    });

    it("passes through null when DataCite has no record of the DOI", async () => {
      const doi = `${PREFIX}/doi-info-unknown-to-datacite`;
      const { owner, pub } = await ownedPublication(
        "doiinfonorecord",
        "doi-info-no-record-publication",
        { doi }
      );

      const resp = await owner.client.get(doiPath(pub.id, "?expand=datacite"));

      expect(resp.status, resp.text).toBe(200);
      expect(resp.body).toHaveProperty("datacite", null);
      expect(await getDataciteMockCalls()).toEqual([
        expect.objectContaining({ method: "GET", doi, status: 404 }),
      ]);
    });

    it("returns null without querying DataCite for a publication without a DOI", async () => {
      const { owner, pub } = await ownedPublication(
        "doiinfounminted",
        "doi-info-unminted-publication"
      );

      const resp = await owner.client.get(doiPath(pub.id, "?expand=datacite"));

      expect(resp.status, resp.text).toBe(200);
      expect(resp.body).toHaveProperty("datacite", null);
      expect(await getDataciteMockCalls()).toHaveLength(0);
    });
  });
});
