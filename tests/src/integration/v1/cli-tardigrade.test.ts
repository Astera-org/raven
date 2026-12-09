import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { beforeAll, describe, expect, it } from "vitest";
import {
  cleanDb,
  query,
  registerUserWithId,
  seedSession,
  seedSiteAdmin,
  SERVER_URL,
  TestApiClient,
} from "./helpers.js";

const CLI_DIR = new URL("../../../../cli/", import.meta.url);
const TSX = fileURLToPath(new URL("node_modules/.bin/tsx", CLI_DIR));
const CLI_ENTRY = fileURLToPath(new URL("src/index.ts", CLI_DIR));
const FIXTURE_DIR = new URL("../../../fixtures/myst/", import.meta.url);
const MEDIA_DIR = new URL("../../../fixtures/media/", import.meta.url);
const MDAST = "application/vnd.thestacks.mdast+json";

/**
 * Each stub is referenced by one kind of reference only, so a kind the CLI
 * misses leaves its file un-uploaded instead of being covered by another's.
 */
const SUPPORTED: [string, string][] = [
  ["blank.html", "{iframe}"],
  ["pixel.png", "Markdown image"],
  ["pixel-orient6.jpg", "reference-style Markdown image"],
  ["pixel-animated.gif", "{figure} image"],
  ["pixel.mp4", "{figure} video"],
  ["pixel.svg", "{image} directive"],
  ["pixel-prolog.svg", "HTML <img> block"],
  ["pixel-2x1.svg", "inline HTML <img>"],
  ["pixel-rot90.mp4", "HTML <video src>"],
  ["pixel-1x2.svg", "HTML <video poster>"],
  ["silence.mp3", "HTML <audio src>"],
  ["silence-2s.mp3", "HTML <source src>"],
];

/**
 * Kinds the CLI doesn't upload yet, but should. `it.fails` turns their tests
 * red once they're uploaded, so they can move to SUPPORTED.
 */
const UNSUPPORTED: [string, string][] = [["blank-a4.pdf", "{download}"]];

const run = promisify(execFile);

interface Created {
  source: string;
  mediaAssets: { publicUrl: string; kind: string }[];
  messages: { severity: string; message: string; line?: number }[];
}

/** `media_<sha256><ext>`, the name the backend stores an upload under. */
function storedName(name: string): string {
  const bytes = readFileSync(new URL(name, MEDIA_DIR));
  const hash = createHash("sha256").update(bytes).digest("hex");
  return `media_${hash}${extname(name)}`;
}

async function createWithCli(): Promise<Created> {
  const { userIds } = await registerUserWithId();
  await seedSiteAdmin(userIds.id_int);
  const { token } = await seedSession(userIds.id);

  const dir = await mkdtemp(join(tmpdir(), "raven-cli-tardigrade-"));
  await cp(fileURLToPath(FIXTURE_DIR), dir, { recursive: true });
  await mkdir(join(dir, "media"));
  await cp(fileURLToPath(MEDIA_DIR), join(dir, "media"), { recursive: true });

  const { stdout } = await run(
    TSX,
    [CLI_ENTRY, "pubs", "create", "tardigrade.md", "--json"],
    {
      cwd: dir,
      env: {
        ...process.env,
        RAVEN_API_URL: SERVER_URL,
        RAVEN_TOKEN: token,
        RAVEN_CONFIG_DIR: join(dir, ".config"),
      },
    }
  );
  const { publicationId, versionId } = JSON.parse(stdout) as {
    publicationId: string;
    versionId: string;
  };

  const [version] = await query<{ import_document_body: string }>(
    `SELECT import_document_body FROM versions WHERE id = '${versionId}'`
  );
  const client = new TestApiClient();
  client.useSession(token);
  const draft = await client.get(
    `/api/v1/publications/id/${publicationId}/draft`
  );
  expect(draft.status).toBe(200);
  const mdast = await client
    .get(`/api/v1/publications/id/${publicationId}/draft`)
    .set("Accept", MDAST);
  expect(mdast.status).toBe(200);

  return {
    source: version!.import_document_body,
    mediaAssets: draft.body.publication.mediaAssets,
    messages: JSON.parse(mdast.text).messages,
  };
}

function expectUploaded(created: Created, name: string): void {
  expect(created.source).not.toContain(`media/${name}`);
  expect(created.source).toContain(storedName(name));
  expect(created.mediaAssets.map((asset) => asset.publicUrl)).toContainEqual(
    expect.stringContaining(storedName(name))
  );
}

describe("raven pubs create with the tardigrade fixture", () => {
  let created: Created;

  // One CLI run shared by every test. db.ts cleans before each test, not
  // before beforeAll, so clean here to not start from the last file's rows.
  beforeAll(async () => {
    await cleanDb();
    created = await createWithCli();
  }, 60_000);

  it.each(SUPPORTED)("(supported) uploads %s, used as a %s", (name) => {
    expectUploaded(created, name);
  });

  it.fails.each(UNSUPPORTED)(
    "(unsupported) uploads %s, used as a %s",
    (name) => {
      expectUploaded(created, name);
    }
  );

  it("uploads nothing else", () => {
    expect(created.mediaAssets).toHaveLength(SUPPORTED.length);
  });

  it("leaves paths in code alone", () => {
    expect(created.source.match(/media\/not-uploaded\.png/g)).toHaveLength(2);
  });

  it("leaves remote media alone", () => {
    expect(created.source).toContain(
      "https://assets.pubpub.org/778zj7jh/Video1-11686808283412.mp4"
    );
    expect(created.source).toContain("https://httpbin.org/forms/post");
  });

  it("builds the AST with only the known gaps as warnings", () => {
    const rawHtml = {
      severity: "warning",
      message:
        "Raw HTML is not rendered on thestacks.org yet and will be left out",
    };
    expect(
      created.messages
        .filter(({ severity }) => severity === "warning")
        .map(({ severity, message }) => ({ severity, message }))
    ).toEqual([
      {
        severity: "warning",
        message: 'Could not link citation with label "not-in-the-bib".',
      },
      // The two <audio> players in the introduction.
      rawHtml,
      rawHtml,
      // The <p> block under "Divs and raw content".
      rawHtml,
      { severity: "warning", message: "{embed} is not supported yet" },
      // <img> block, inline <img>, <video> and <audio><source>.
      rawHtml,
      rawHtml,
      rawHtml,
      rawHtml,
    ]);
  });

  it("builds the AST without errors", () => {
    expect(
      created.messages
        .filter(({ severity }) => severity === "error")
        .map(({ severity, message }) => ({ severity, message }))
    ).toEqual([]);
  });
});
