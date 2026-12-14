import { ESLintUtils } from "@typescript-eslint/utils";

import { mayBeTxDrizzleDb } from "./db-types.js";

type MessageIds = "nestedDbTransaction";

const createRule = ESLintUtils.RuleCreator((name) => `internal-rule/${name}`);

export const noNestedDbTransaction = createRule<[], MessageIds>({
  name: "no-nested-db-transaction",
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow calling `.transaction()` on a Drizzle client that may already be a transaction, which opens a savepoint.",
    },
    schema: [],
    messages: {
      nestedDbTransaction:
        "'{{text}}' may already be a transaction, so `.transaction()` opens a savepoint. Drizzle names savepoints by depth, so concurrent calls in one transaction collide. Join the transaction instead: `this.inTransaction(...)` in a repository, or `repos.transaction(...)`.",
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context);
    const checker = services.program.getTypeChecker();

    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.property.type !== "Identifier" ||
          callee.property.name !== "transaction" ||
          !mayBeTxDrizzleDb(services.getTypeAtLocation(callee.object), checker)
        ) {
          return;
        }
        context.report({
          node: callee.object,
          messageId: "nestedDbTransaction",
          data: { text: context.sourceCode.getText(callee.object) },
        });
      },
    };
  },
});
