import { existsSync } from "node:fs";
import path from "node:path";

import {
  AST_NODE_TYPES,
  ESLintUtils,
  type TSESTree,
} from "@typescript-eslint/utils";

import { toAliasedSpecifier } from "./prefer-api-version-alias.js";

type MessageIds = "noParentImport" | "preferAlias";

const packageRootCache = new Map<string, string | null>();

function findPackageRoot(dir: string): string | null {
  const cached = packageRootCache.get(dir);
  if (cached !== undefined) return cached;

  const parent = path.dirname(dir);
  const root = existsSync(path.join(dir, "package.json"))
    ? dir
    : parent === dir
      ? null
      : findPackageRoot(parent);
  packageRootCache.set(dir, root);
  return root;
}

// Only targets inside the package's src/ have a `#src` alias to point at.
function toSrcSpecifier(filename: string, value: string): string | null {
  const fileDir = path.dirname(filename);
  const packageRoot = findPackageRoot(fileDir);
  if (!packageRoot) return null;

  const target = path.resolve(fileDir, value);
  const fromSrc = path.relative(path.join(packageRoot, "src"), target);
  if (fromSrc.startsWith("..") || path.isAbsolute(fromSrc)) return null;

  const generic = `#src/${fromSrc.split(path.sep).join("/")}`;
  return toAliasedSpecifier(generic) ?? generic;
}

const createRule = ESLintUtils.RuleCreator((name) => `internal-rule/${name}`);

export const noParentRelativeImport = createRule<[], MessageIds>({
  name: "no-parent-relative-import",
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Use a path alias instead of a relative import from a parent directory.",
    },
    fixable: "code",
    schema: [],
    messages: {
      noParentImport:
        "Relative imports from parent directories are not allowed. Use a path alias (e.g. `#src/...`) instead.",
      preferAlias: "Use '{{suggested}}' instead of '{{found}}'.",
    },
  },
  defaultOptions: [],
  create(context) {
    function checkLiteralSource(source: TSESTree.StringLiteral) {
      if (!source.value.startsWith("../")) return;

      const suggested = toSrcSpecifier(context.filename, source.value);
      if (!suggested) {
        context.report({ node: source, messageId: "noParentImport" });
        return;
      }

      context.report({
        node: source,
        messageId: "preferAlias",
        data: { found: source.value, suggested },
        fix(fixer) {
          const quote = source.raw[0];
          return fixer.replaceText(source, `${quote}${suggested}${quote}`);
        },
      });
    }

    return {
      ImportDeclaration(node) {
        checkLiteralSource(node.source);
      },
      ExportNamedDeclaration(node) {
        if (node.source) checkLiteralSource(node.source);
      },
      ExportAllDeclaration(node) {
        checkLiteralSource(node.source);
      },
      ImportExpression(node) {
        const { source } = node;
        if (
          source.type === AST_NODE_TYPES.Literal &&
          typeof source.value === "string"
        ) {
          checkLiteralSource(source);
        }
      },
      TSImportType(node) {
        checkLiteralSource(node.source);
      },
    };
  },
});
