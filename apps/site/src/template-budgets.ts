import { allNodes, field, frontmatterBlock, list, mdxAsAstro, nameOf, parseAstro } from "./template-ast.ts";
import type { AstNode } from "./template-ast.ts";

const budgetKey = /^(deadlineMs|maxAttempts|timeoutMs|maxHistory|ttlMs)$/u;
const requiredKeys = ["deadlineMs", "maxAttempts"];

function numericLiteral(node: AstNode | undefined): boolean {
  if (node?.type === "Literal") return typeof node["value"] === "number";
  if (node?.type === "UnaryExpression") return numericLiteral(field(node, "argument"));
  if (node?.type !== "BinaryExpression") return false;
  return numericLiteral(field(node, "left")) && numericLiteral(field(node, "right"));
}

/** An object literal, also behind `as const` or `satisfies`. */
function objectLiteral(node: AstNode | undefined): AstNode | undefined {
  if (node?.type === "TSAsExpression" || node?.type === "TSSatisfiesExpression") {
    return objectLiteral(field(node, "expression"));
  }
  return node?.type === "ObjectExpression" ? node : undefined;
}

/** A budget given as a number. `maxAttempts: 1` is allowed: a call that must not retry says so. */
function literalBudget(node: AstNode): boolean {
  if (node.type !== "Property" || !budgetKey.test(nameOf(field(node, "key")))) return false;
  const value = field(node, "value");
  return numericLiteral(value) && !(nameOf(field(node, "key")) === "maxAttempts" && value?.["value"] === 1);
}

/**
 * The budget keys an options object leaves out. A spread of a local object literal passes that object's keys. Any
 * other spread, such as `...limitsFor("http", limits)`, cannot be read here and counts as passing every key.
 */
function missingKeys(options: AstNode, locals: ReadonlyMap<string, AstNode>): string[] {
  const keys: string[] = [];
  for (const property of list(options, "properties")) {
    if (property.type !== "SpreadElement") keys.push(nameOf(field(property, "key")));
    else {
      const local = locals.get(nameOf(field(property, "argument")));
      if (!local) return [];
      keys.push(...list(local, "properties").map((entry) => nameOf(field(entry, "key"))));
    }
  }
  return requiredKeys.filter((key) => !keys.includes(key));
}

function localObjects(nodes: readonly AstNode[]): ReadonlyMap<string, AstNode> {
  const locals = new Map<string, AstNode>();
  for (const node of nodes) {
    const object = node.type === "VariableDeclarator" ? objectLiteral(field(node, "init")) : undefined;
    if (object) locals.set(nameOf(field(node, "id")), object);
  }
  return locals;
}

/** A call to `safeFetch`, directly or as a member such as `http.safeFetch`. */
function callsSafeFetch(node: AstNode): boolean {
  const callee = field(node, "callee");
  const name = callee?.type === "MemberExpression" ? nameOf(field(callee, "property")) : nameOf(callee);
  return node.type === "CallExpression" && name === "safeFetch";
}

/** What a `safeFetch` call leaves out of its budget. Options passed by name are read when a local object holds them. */
function unbudgetedCall(node: AstNode, locals: ReadonlyMap<string, AstNode>): string[] {
  if (!callsSafeFetch(node)) return [];
  const options = list(node, "arguments")[1];
  if (options === undefined) return requiredKeys;
  const object = objectLiteral(options) ?? locals.get(nameOf(options));
  return object ? missingKeys(object, locals) : [];
}

/** `safeFetch` calls without a deadline or attempt count, and budgets given as numbers, in a template's code. */
export function findBudgetGaps(file: string, source: string): string[] {
  const code = file.endsWith(".mdx") ? mdxAsAstro(source.replace(frontmatterBlock, "")) : source;
  const { root, errors } = parseAstro(code);
  const nodes = root ? allNodes(root) : [];
  const locals = localObjects(nodes);
  return [
    ...errors,
    ...nodes.flatMap((node) => {
      const text = code.slice(node.start, node.end);
      const missing = unbudgetedCall(node, locals);
      return [
        ...(literalBudget(node) ? [text] : []),
        ...(missing.length > 0 ? [`${text} leaves out ${missing.join(", ")}`] : []),
      ];
    }),
  ];
}
