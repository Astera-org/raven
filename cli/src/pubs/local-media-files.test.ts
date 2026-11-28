import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readLocalMediaFiles } from "./local-media-files.js";
import { readPublicationInput } from "./read-input.js";

describe("readLocalMediaFiles", () => {
  it("warns that iframe HTML is uploaded without the files it depends on", async () => {
    const directory = await mkdtemp(join(tmpdir(), "raven-local-media-"));
    await writeFile(
      join(directory, "paper.md"),
      ":::{iframe} scrolly.html\n:::\n\n![](plot.png)\n"
    );
    await writeFile(join(directory, "scrolly.html"), "<script src=app.js>");
    await writeFile(join(directory, "plot.png"), "png");

    const { files, warnings } = await readLocalMediaFiles(
      await readPublicationInput(join(directory, "paper.md"))
    );

    expect(files.map(({ target }) => target)).toEqual([
      "plot.png",
      "scrolly.html",
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(
      /scrolly\.html is uploaded without the files it depends on, so it must be self-contained/
    );
  });
});
