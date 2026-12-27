import {
  childNodes,
  field,
  frontmatterBlock,
  list,
  mdxAsAstro,
  nameOf,
  parseAstro,
  stringValue,
} from "./template-ast.ts";
import type { AstNode } from "./template-ast.ts";

const letters = /\p{L}{2,}/u;
const textAttribute =
  /^(aria-[\w-]+|alt|title|placeholder|label|lang|content|description|text|tagline|heading|value|set:text|set:html)$/u;
/** Starlight frontmatter keys that hold copy: the page's, the splash hero's, its actions', the banner's and the sidebar's. */
const copyFrontmatterKey = /^\s*(?:-\s+)?["']?(title|description|tagline|text|content|label)["']?\s*:/gmu;
const urlAttribute = /^(href|src)$/u;
const absoluteUrl = /^(?:[a-z][a-z\d+.-]*:|\/\/)/iu;
const ariaToken = /^(true|false)$/u;
const identifierKey = /^[A-Za-z_$][\w$]*$/u;
/** The `data-*` hooks that the markup and its script share, as an attribute name or a presence selector. */
const dataHook = /^\[?data-[a-z\d-]+\]?$/u;
/** DOM methods whose first argument is a selector, or an attribute, element or event name, never copy. */
const domNameMethods = new Set([
  "addEventListener",
  "closest",
  "createElement",
  "getAttribute",
  "getElementById",
  "getElementsByClassName",
  "getElementsByTagName",
  "hasAttribute",
  "matches",
  "querySelector",
  "querySelectorAll",
  "removeAttribute",
  "removeEventListener",
  "setAttribute",
  "toggleAttribute",
]);

type Collector = {
  readonly source: string;
  readonly add: (node: AstNode, text?: string) => void;
  readonly visit: (node: AstNode | undefined) => void;
};
type Handlers = Readonly<Record<string, (node: AstNode) => void>>;

function literalAttributeIsCopy(name: string, value: string, viewport: boolean): boolean {
  if (urlAttribute.test(name)) return absoluteUrl.test(value);
  if (!textAttribute.test(name) || value === "") return false;
  if (name.startsWith("aria-")) return !ariaToken.test(value);
  return !(name === "content" && viewport);
}

function visitElement(node: AstNode, { add, visit }: Collector): void {
  const opening = field(node, "openingElement");
  const attributes = list(opening, "attributes");
  const viewport = attributes.some(
    (attribute) =>
      nameOf(field(attribute, "name")) === "name" && stringValue(field(attribute, "value")) === "viewport",
  );
  for (const attribute of attributes) {
    const literal = stringValue(field(attribute, "value"));
    if (literal === undefined) childNodes(attribute).forEach(visit);
    else if (literalAttributeIsCopy(nameOf(field(attribute, "name")), literal, viewport)) add(attribute);
  }
  if (nameOf(field(opening, "name")) !== "style") list(node, "children").forEach(visit);
}

/** Text, literal attributes and strings. An import names a module, and a comment or a type is never shown. */
function markupHandlers(collector: Collector): Handlers {
  const { source, add, visit } = collector;
  const skip = () => undefined;
  return {
    Literal: (node) => {
      const value = stringValue(node);
      if (value !== undefined && letters.test(value) && !dataHook.test(value)) add(node);
    },
    TemplateLiteral: (node) => {
      if (list(node, "quasis").some((quasi) => letters.test(source.slice(quasi.start, quasi.end)))) add(node);
      list(node, "expressions").forEach(visit);
    },
    JSXText: (node) => {
      for (const word of source.slice(node.start, node.end).split(/\s+/u)) if (letters.test(word)) add(node, word);
    },
    JSXElement: (node) => visitElement(node, collector),
    ImportDeclaration: skip,
    ImportExpression: skip,
    ExportAllDeclaration: skip,
    ExportNamedDeclaration: (node) => visit(field(node, "declaration")),
    TSTypeAliasDeclaration: skip,
    TSInterfaceDeclaration: skip,
    AstroComment: skip,
  };
}

/** A property name, a lookup by identifier-like key, a DOM name argument or a CSS value is code, not copy. */
function codeHandlers({ visit }: Collector): Handlers {
  const property = (node: AstNode) => {
    if (node["computed"] === true) visit(field(node, "key"));
    visit(field(node, "value"));
  };
  return {
    Property: property,
    PropertyDefinition: property,
    MethodDefinition: property,
    MemberExpression: (node) => {
      visit(field(node, "object"));
      const key = field(node, "property");
      const name = stringValue(key);
      if (node["computed"] === true && !(name !== undefined && identifierKey.test(name))) visit(key);
    },
    CallExpression: (node) => {
      const callee = field(node, "callee");
      visit(callee);
      const named = callee?.type === "MemberExpression" && domNameMethods.has(nameOf(field(callee, "property")));
      list(node, "arguments")
        .slice(named ? 1 : 0)
        .forEach(visit);
    },
    AssignmentExpression: (node) => {
      const left = field(node, "left");
      visit(left);
      const target = field(left, "object");
      const styled = target?.type === "MemberExpression" && nameOf(field(target, "property")) === "style";
      if (!styled) visit(field(node, "right"));
    },
  };
}

/** Copy, languages and origins written as literals in an Astro template, in source order. */
function astroLiterals(source: string): string[] {
  const { root, errors } = parseAstro(source);
  const findings = errors.map((text) => ({ start: -1, text }));
  const handlers: Record<string, (node: AstNode) => void> = {};
  const collector: Collector = {
    source,
    add: (node, text = source.slice(node.start, node.end)) => findings.push({ start: node.start, text }),
    visit: (node) => {
      if (!node) return;
      const handler = handlers[node.type];
      if (handler) handler(node);
      else childNodes(node).forEach(collector.visit);
    },
  };
  Object.assign(handlers, markupHandlers(collector), codeHandlers(collector));
  collector.visit(root);
  return findings.toSorted((a, b) => a.start - b.start).map(({ text }) => text);
}

/** Copy, languages and origins a template writes itself instead of taking from the config contract. */
export function findLiterals(file: string, source: string): string[] {
  if (!file.endsWith(".mdx")) return astroLiterals(source);
  const match = frontmatterBlock.exec(source);
  const body = source.slice(match?.[0].length ?? 0);
  return [...(match?.[1]?.match(copyFrontmatterKey) ?? []), ...astroLiterals(mdxAsAstro(body))];
}
