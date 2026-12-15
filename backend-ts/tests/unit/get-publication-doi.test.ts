import type * as DataciteClient from "#src/lib/datacite/client.js";
import { DataciteRequestError } from "#src/lib/errors/datacite-request-error.js";
import { type getPublicationDoiRoute } from "#v1/routes/publications/get-publication-doi.js";
import { GetPublicationDoiQuerySchema } from "#v1/routes/publications/route-requests/get-publication-doi.js";
import { type HandlerContext } from "#v1/types/handler.js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getConfig: vi.fn(),
  dataciteRawGet: vi.fn(),
  logger: { error: vi.fn() },
  repos: {
    publications: { findByIdOrSlug: vi.fn(), canEdit: vi.fn() },
    orgs: { listPotentialOrgsForPublication: vi.fn() },
  },
}));

vi.mock("#src/config.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getConfig: mocks.getConfig,
}));

vi.mock("#src/lib/datacite/client.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  dataciteRawGet: mocks.dataciteRawGet,
}));

vi.mock("#v1/db-repositories/index.js", () => ({
  makeRepositories: () => mocks.repos,
}));

vi.mock("#src/lib/logger.js", () => ({ logger: mocks.logger }));

const { getPublicationDoiHandler } =
  await import("#v1/routes/publications/get-publication-doi.js");
const { dataciteRawGet: realDataciteRawGet } = await vi.importActual<
  typeof DataciteClient
>("#src/lib/datacite/client.js");

const CONFIG = {
  ENVIRONMENT: "test",
  BASE_URL_API: "https://api.example.org/api",
  DATACITE_NAME: "test-datacite-name",
  DATACITE_PASSWORD: "test-datacite-password",
  DATACITE_PREFIX: "10.83972",
};

const PUBLICATION = {
  id: "01KX2C5W4Q8T3VZ9M6N7P1R0BD",
  slug: "doi-info-unit-publication",
  ownerId: "01KX2C5W4Q8T3VZ9M6N7P1R0OW",
  doi: "10.83972/pff0-ck46",
};

function context(expand: string[]) {
  return {
    json: (body: unknown, status: number) => Response.json(body, { status }),
    req: {
      valid: (target: "param" | "query") =>
        target === "param" ? { idOrSlug: PUBLICATION.slug } : { expand },
    },
    var: { user: { id: PUBLICATION.ownerId } },
  } as unknown as HandlerContext<typeof getPublicationDoiRoute>;
}

async function respond(expand: string[]) {
  const resp = await getPublicationDoiHandler(context(expand));
  return { status: resp.status, body: await resp.json() };
}

describe("GetPublicationDoiQuerySchema expand", () => {
  it.each([
    ["comma-separated", "eligibility,datacite", ["eligibility", "datacite"]],
    [
      "repeated and comma-separated",
      ["datacite", "eligibility,datacite"],
      ["datacite", "eligibility", "datacite"],
    ],
    ["padded, with empty entries", " eligibility , ,", ["eligibility"]],
  ])("accepts %s values", (_label, expand, expected) => {
    expect(GetPublicationDoiQuerySchema.parse({ expand })).toEqual({
      expand: expected,
    });
  });

  it("rejects an unknown value among known ones", () => {
    expect(
      GetPublicationDoiQuerySchema.safeParse({ expand: "eligibility,versions" })
        .success
    ).toBe(false);
  });
});

// The integration stack always has DataCite credentials, a prefix and an
// `/api`-suffixed BASE_URL_API, and its DataCite mock can't fail a GET, so
// these branches can only be reached here.
describe("GET /v1/publications/{idOrSlug}/doi", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getConfig.mockReturnValue(CONFIG);
    mocks.repos.publications.findByIdOrSlug.mockResolvedValue(PUBLICATION);
    mocks.repos.publications.canEdit.mockResolvedValue(true);
    mocks.repos.orgs.listPotentialOrgsForPublication.mockResolvedValue([
      { name: "Minting Org", doiMintingEnabled: true },
    ]);
  });

  it.each([
    ["with", "https://api.example.org/api"],
    ["without", "https://api.example.org"],
  ])(
    "links to itself absolutely when BASE_URL_API is configured %s its /api suffix",
    async (_label, baseUrlApi) => {
      mocks.getConfig.mockReturnValue({ ...CONFIG, BASE_URL_API: baseUrlApi });

      const { body } = await respond([]);

      expect(body).toEqual({
        type: "publication-doi-info",
        doi: PUBLICATION.doi,
        url: `https://doi.org/${PUBLICATION.doi}`,
        links: [
          {
            rel: "self",
            href: `https://api.example.org/api/v1/publications/${PUBLICATION.id}/doi`,
          },
        ],
      });
    }
  );

  it("reports minting under the configured prefix, trimmed", async () => {
    mocks.getConfig.mockReturnValue({
      ...CONFIG,
      DATACITE_PREFIX: " 10.83972 ",
    });

    const { body } = await respond(["eligibility"]);

    expect(body.eligibility).toEqual({
      minting: true,
      selfMinting: false,
      prefix: "10.83972",
    });
  });

  it.each([
    ["no DataCite name", { DATACITE_NAME: "" }],
    ["no DataCite password", { DATACITE_PASSWORD: "" }],
    ["a blank DataCite prefix", { DATACITE_PREFIX: "  " }],
  ])(
    "doesn't report minting for a minting org with %s",
    async (_label, override) => {
      mocks.getConfig.mockReturnValue({ ...CONFIG, ...override });

      const { body } = await respond(["eligibility"]);

      expect(body.eligibility).toEqual({
        minting: false,
        selfMinting: false,
        prefix: null,
      });
    }
  );

  it("responds 503 when a production server has no DataCite credentials", async () => {
    mocks.getConfig.mockReturnValue({
      ...CONFIG,
      ENVIRONMENT: "production",
      DATACITE_NAME: "",
      DATACITE_PASSWORD: "",
    });
    mocks.dataciteRawGet.mockImplementation(realDataciteRawGet);

    const { status, body } = await respond(["datacite"]);

    expect(status).toBe(503);
    expect(body).toEqual({
      type: "application_error",
      errors: {
        datacite: {
          message: "DataCite credentials are not configured on this server",
        },
      },
    });
  });

  it("responds 502 and logs when DataCite can't be queried", async () => {
    const error = new DataciteRequestError(
      PUBLICATION.doi,
      503,
      `DataCite GET for ${PUBLICATION.doi} returned 503`
    );
    mocks.dataciteRawGet.mockRejectedValue(error);

    const { status, body } = await respond(["datacite"]);

    expect(status).toBe(502);
    expect(body).toEqual({
      type: "application_error",
      errors: { datacite: { message: "Failed to query Datacite" } },
    });
    expect(mocks.logger.error).toHaveBeenCalledWith(
      { err: error, publicationId: PUBLICATION.id },
      "DataCite GET failed"
    );
  });
});
