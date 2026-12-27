// The site's template checks read Astro templates and MDX pages through the Astro compiler's parser, because tsc
// and ast-grep read neither format. The parser sees markup inside expressions, `<script>` code and strings that hold
// a brace, which a regular expression cannot.
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "@astrojs/compiler-rs";

export type AstNode = {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [key: string]: unknown;
};

/** Keys that hold type syntax, which never reaches the page. */
const typeKeys = new Set([
  "typeAnnotation",
  "typeArguments",
  "typeParameters",
  "returnType",
  "superTypeArguments",
]);
const mdxStatement = /^(?:import|export)\b.*$/gmu;
export const frontmatterBlock = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u;

function isNode(value: unknown): value is AstNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    typeof value.type === "string" &&
    "start" in value &&
    typeof value.start === "number"
  );
}

export function field(node: AstNode | undefined, key: string): AstNode | undefined {
  const value = node?.[key];
  return isNode(value) ? value : undefined;
}

export function list(node: AstNode | undefined, key: string): AstNode[] {
  const value = node?.[key];
  return Array.isArray(value) ? value.filter(isNode) : [];
}

/** A node's children, without its type syntax. */
export function childNodes(node: AstNode): AstNode[] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeKeys.has(key) ? [] : (Array.isArray(value) ? value : [value]).filter(isNode),
  );
}

export function allNodes(node: AstNode): AstNode[] {
  return [node, ...childNodes(node).flatMap(allNodes)];
}

export function stringValue(node: AstNode | undefined): string | undefined {
  return node?.type === "Literal" && typeof node["value"] === "string" ? node["value"] : undefined;
}

/** The name of an identifier, a string key or a JSX name, or `""` for anything else. */
export function nameOf(node: AstNode | undefined): string {
  if (node?.type === "JSXNamespacedName")
    return `${nameOf(field(node, "namespace"))}:${nameOf(field(node, "name"))}`;
  const name = node?.["name"];
  return typeof name === "string" ? name : (stringValue(node) ?? "");
}

/** The parsed template, and each parse error as a message the checks report. */
export function parseAstro(source: string): { root: AstNode | undefined; errors: string[] } {
  const { ast, diagnostics } = parse(source);
  const root: unknown = ast;
  const errors = diagnostics
    .filter(({ severity }) => severity === "error")
    .map(({ text }) => `parse error: ${text}`);
  return { root: isNode(root) ? root : undefined, errors };
}

/** An MDX page's body, with its import and export lines moved into frontmatter so the parser reads them as code. */
export function mdxAsAstro(body: string): string {
  return `---\n${(body.match(mdxStatement) ?? []).join("\n")}\n---\n${body.replace(mdxStatement, "")}`;
}

/** The site's Astro templates and MDX pages, relative to the site root. */
export async function siteTemplates(siteRoot: string): Promise<string[]> {
  const files = await Promise.all(
    ["guest", "src"].map(async (dir) =>
      (await readdir(join(siteRoot, dir), { recursive: true }))
        .filter((file) => file.endsWith(".astro") || file.endsWith(".mdx"))
        .map((file) => join(dir, file)),
    ),
  );
  return files.flat();
}
