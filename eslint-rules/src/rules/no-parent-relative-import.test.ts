import path from "node:path";

import { Linter } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import plugin from "../index.js";

const linter = new Linter();

const config = [
  {
    files: ["**/*.ts"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 2022 as const,
        sourceType: "module" as const,
      },
    },
    plugins: { raven: plugin },
    rules: { "raven/no-parent-relative-import": "error" as const },
  },
];

// The rule resolves aliases against the nearest package.json, so filenames
// sit inside this package: its src/ stands in for backend-ts/src/.
const packageRoot = path.resolve(import.meta.dirname, "../..");
const inSrc = path.join(packageRoot, "src/lib/importers/file.ts");
const outsideSrc = path.join(packageRoot, "scripts/tools/file.ts");

function lint(code: string, filename = inSrc) {
  return linter.verify(code, config as never, filename);
}

function fix(code: string, filename = inSrc) {
  return linter.verifyAndFix(code, config as never, filename);
}

describe("no-parent-relative-import", () => {
  it("suggests the #src alias and fixes to it", () => {
    const code = 'import { a } from "../media/to-queued-media.js";\n';
    const messages = lint(code);

    expect(messages).toHaveLength(1);
    expect(messages[0]?.message).toBe(
      "Use '#src/lib/media/to-queued-media.js' instead of '../media/to-queued-media.js'."
    );
    expect(fix(code).output).toBe(
      'import { a } from "#src/lib/media/to-queued-media.js";\n'
    );
  });

  it("uses the #v0/#v1 aliases for the API directories", () => {
    expect(fix('import a from "../../api-v1/routes/a.js";\n').output).toBe(
      'import a from "#v1/routes/a.js";\n'
    );
    expect(fix("import b from '../../api-v0/b.js';\n").output).toBe(
      "import b from '#v0/b.js';\n"
    );
  });

  it("flags re-exports, dynamic imports and import types", () => {
    expect(fix('export * from "../a.js";\n').output).toBe(
      'export * from "#src/lib/a.js";\n'
    );
    expect(fix('const a = () => import("../a.js");\n').output).toBe(
      'const a = () => import("#src/lib/a.js");\n'
    );
    expect(fix('type A = import("../a.js").A;\n').output).toBe(
      'type A = import("#src/lib/a.js").A;\n'
    );
  });

  it("reports without a fix when the target is outside src/", () => {
    const code = 'import a from "../a.js";\n';
    const messages = lint(code, outsideSrc);

    expect(messages).toHaveLength(1);
    expect(messages[0]?.messageId).toBe("noParentImport");
    expect(fix(code, outsideSrc).output).toBe(code);
  });

  it("does not flag same-directory, alias or package imports", () => {
    expect(lint('import a from "./a.js";\n')).toHaveLength(0);
    expect(lint('import b from "#src/lib/b.js";\n')).toHaveLength(0);
    expect(lint('import fs from "node:fs";\n')).toHaveLength(0);
  });
});
