// This check reads Astro and MDX with regular expressions, not a parser, so it cannot see:
// - markup inside an expression, such as `{cond && <p>…</p>}` or a ternary that returns markup;
// - strings inside `<script>` blocks, which it skips;
// - a `{` or `}` inside a string, which throws off its expression depth count.
// The config audit's WS-7 guardrails track these gaps.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

const siteRoot = join(import.meta.dirname, "..");

async function templates(): Promise<string[]> {
  const files = await Promise.all(
    ["guest", "src"].map(async (dir) =>
      (await readdir(join(siteRoot, dir), { recursive: true }))
        .filter((file) => file.endsWith(".astro") || file.endsWith(".mdx"))
        .map((file) => join(dir, file)),
    ),
  );
  return files.flat();
}

const letters = /\p{L}{2,}/u;
const textAttribute =
  /^(aria-[\w-]+|alt|title|placeholder|label|lang|content|description|text|tagline|heading|value|set:text|set:html)$/u;
/** Starlight frontmatter keys that hold copy: the page's, the splash hero's, its actions', the banner's and the sidebar's. */
const copyFrontmatterKey = /^\s*(?:-\s+)?["']?(title|description|tagline|text|content|label)["']?\s*:/gmu;
/** A start tag, end tag or doctype. A `>` inside a quoted attribute value does not end it. */
const tagPattern = /<[!/]?[A-Za-z](?:"[^"]*"|'[^']*'|[^>"'])*>/gu;
const urlAttribute = /^(href|src)$/u;
const absoluteUrl = /^(?:[a-z][a-z\d+.-]*:|\/\/)/iu;
const ariaToken = /^(true|false)$/u;

function withoutComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/(^|\s)\/\/.*$/gmu, "$1");
}

/**
 * String and template literals with copy in them. A template literal's placeholders are not copy, and neither is
 * an identifier used as a property key, as in `PublicLocalization["locale"]`.
 */
function stringLiterals(code: string): string[] {
  const source = withoutComments(code).replace(/\[\s*(["'])[A-Za-z_$][\w$]*\1\s*\]/gu, "[]");
  const literals = source.match(/(["'`])(?:\\.|(?!\1)[\s\S])*?\1/gu) ?? [];
  return literals.filter((literal) => letters.test(literal.replace(/\$\{[^}]*\}/gu, "")));
}

/** Splits markup into its `{…}` expressions, which may nest, and the markup with each replaced by `{}`. */
function splitExpressions(source: string): { markup: string; expressions: string[] } {
  const expressions: string[] = [];
  let markup = "";
  let expression = "";
  let depth = 0;
  for (const char of source) {
    if (char === "{" && depth++ === 0) continue;
    if (char === "}" && depth > 0 && --depth === 0) {
      expressions.push(expression);
      expression = "";
      markup += "{}";
      continue;
    }
    if (depth > 0) expression += char;
    else markup += char;
  }
  return { markup, expressions };
}

function literalAttributes(tag: string): string[] {
  const viewport = /\bname\s*=\s*["']?viewport\b/u.test(tag);
  const attributes = tag.matchAll(/([A-Za-z_:][-\w:.]*)\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`{}]+)/gu);
  return [...attributes]
    .filter(([, name = "", quoted = ""]) => {
      const value = quoted.replace(/^["']|["']$/gu, "");
      if (urlAttribute.test(name)) return absoluteUrl.test(value);
      if (!textAttribute.test(name) || value === "") return false;
      if (name.startsWith("aria-")) return !ariaToken.test(value);
      return !(name === "content" && viewport);
    })
    .map(([attribute = ""]) => attribute);
}

/** Copy, languages and origins a template writes itself instead of taking from the config contract. */
function findLiterals(file: string, source: string): string[] {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(source);
  const frontmatter = match?.[1] ?? "";
  let body = source.slice(match?.[0].length ?? 0).replace(/<(script|style)\b[\s\S]*?<\/\1>/gu, "");
  const findings: string[] = [];
  if (file.endsWith(".mdx")) {
    findings.push(...(frontmatter.match(copyFrontmatterKey) ?? []));
    const statements = body.match(/^(?:import|export)\b.*$/gmu) ?? [];
    findings.push(...statements.filter((line) => line.startsWith("export")).flatMap(stringLiterals));
    body = body.replace(/^(?:import|export)\b.*$/gmu, "");
  } else {
    findings.push(...stringLiterals(frontmatter.replace(/^\s*import\b.*$/gmu, "")));
  }
  const { markup, expressions } = splitExpressions(body);
  findings.push(...expressions.flatMap(stringLiterals));
  findings.push(...(markup.match(tagPattern) ?? []).flatMap(literalAttributes));
  const text = markup.replace(tagPattern, " ").replace(/\{\}/gu, " ");
  return [...findings, ...text.split(/\s+/u).filter((word) => letters.test(word))];
}

// tsc and ast-grep read neither Astro nor MDX, so this check keeps copy out of the site's templates.
test("the site's Astro templates and MDX pages write no copy, language or origin of their own", async () => {
  for (const file of await templates()) {
    const source = await readFile(join(siteRoot, file), "utf8");
    expect({ file, literals: findLiterals(file, source) }).toEqual({ file, literals: [] });
  }
});

/** Each form a template could use to write its own copy: a name, a file, its source and what the check reports. */
const literalCases: readonly (readonly [string, string, string, readonly string[]])[] = [
  ["visible text", "page.astro", "<h1>{heading}</h1><p>Shown here</p>", ["Shown", "here"]],
  ["an aria label", "page.astro", '<nav aria-label="Site navigation"></nav>', ['aria-label="Site navigation"']],
  ["a title attribute", "page.astro", "<a title='Main links' href={home}></a>", ["title='Main links'"]],
  ["alt text", "page.astro", '<img alt="Lectern logo" src={logo} />', ['alt="Lectern logo"']],
  ["a language", "page.astro", '<html lang="en"></html>', ['lang="en"']],
  ["a placeholder", "page.astro", "<input placeholder=Email />", ["placeholder=Email"]],
  ["a meta content", "page.astro", '<meta name="description" content="About us" />', ['content="About us"']],
  [
    "a literal origin",
    "page.astro",
    '<a href="http://127.0.0.1:4321">{home}</a>',
    ['href="http://127.0.0.1:4321"'],
  ],
  [
    "a literal asset",
    "page.astro",
    '<img src="https://cdn.example.test/logo.png" alt={label} />',
    ['src="https://cdn.example.test/logo.png"'],
  ],
  ["a string expression", "page.astro", '<p>{"Ask the Lectern team"}</p>', ['"Ask the Lectern team"']],
  ["a template expression", "page.astro", "<p>{`Back to Lectern`}</p>", ["`Back to Lectern`"]],
  ["copy around a placeholder", "page.astro", "<p>{`Back to ${appName}`}</p>", ["`Back to ${appName}`"]],
  ["a string in an attribute expression", "page.astro", "<nav aria-label={'Links'}></nav>", ["'Links'"]],
  [
    "a string in the frontmatter",
    "page.astro",
    '---\nconst heading = "Welcome";\n---\n<h1>{heading}</h1>',
    ['"Welcome"'],
  ],
  ["a frontmatter title", "page.mdx", "---\ntitle: Help\n---\n", ["title:"]],
  ["a quoted frontmatter key", "page.mdx", '---\n"title": Help\n---\n', ['"title":']],
  ["a nested frontmatter title", "page.mdx", "---\nhero:\n  title: Hi\n---\n", ["  title:"]],
  ["a CRLF frontmatter title", "page.mdx", "---\r\ndescription: About\r\n---\r\n", ["description:"]],
  ["a bracketed key with spaces", "page.astro", '<p>{labels["Ask us"]}</p>', ['"Ask us"']],
  ["a description attribute", "page.astro", '<Card description="Our story" />', ['description="Our story"']],
  ["a text attribute", "page.astro", '<LinkCard text="Read more" href={docs} />', ['text="Read more"']],
  ["a tagline attribute", "page.astro", "<Hero tagline='Write together' />", ["tagline='Write together'"]],
  ["a heading attribute", "page.astro", '<Section heading="Pricing" />', ['heading="Pricing"']],
  ["a value attribute", "page.astro", '<input value="Your name" />', ['value="Your name"']],
  ["a set:text directive", "page.astro", '<p set:text="Welcome back" />', ['set:text="Welcome back"']],
  ["a set:html directive", "page.astro", "<p set:html='<b>Hi</b>' />", ["set:html='<b>Hi</b>'"]],
  ["a splash hero tagline", "page.mdx", "---\nhero:\n  tagline: Write together\n---\n", ["  tagline:"]],
  [
    "a splash hero action text",
    "page.mdx",
    "---\nhero:\n  actions:\n    - text: Start\n      link: /app\n---\n",
    ["    - text:"],
  ],
  ["a banner content", "page.mdx", "---\nbanner:\n  content: New release\n---\n", ["  content:"]],
  ["a sidebar label", "page.mdx", "---\nsidebar:\n  label: Guide\n---\n", ["  label:"]],
  [
    "an MDX export string",
    "page.mdx",
    'export const lead = "Read this first.";\n\n{lead}',
    ['"Read this first."'],
  ],
];

describe("the copy check finds", () => {
  test.each(literalCases)("%s", (_name, file, source, literals) => {
    expect(findLiterals(file, source)).toEqual(literals);
  });
});

test("the copy check accepts expressions, protocol attributes, imports and scripts", () => {
  const page = [
    "---",
    'import Head from "./Head.astro";',
    "const { lang, heading } = settings;",
    'declare const page: { dir: PublicLocalization["direction"] };',
    "---",
    '<html lang={lang}><head><meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" /></head>',
    '<body><nav aria-hidden="true" data-config-nav="homeLabel" class="site-nav">',
    "<a href={APP_ROUTES.home} aria-label={labels.home}>{labels.home}</a></nav>",
    '<script>const selector = ".site-title span";</script></body></html>',
  ].join("\n");
  expect(findLiterals("page.astro", page)).toEqual([]);
  const mdx = [
    "---",
    "template: splash",
    "---",
    'import { APP_ROUTES } from "@acme/config";',
    "export const content = builtSettings.content;",
    '<LinkButton href={APP_ROUTES.help} variant="secondary">{content.navigation.getHelpLabel}</LinkButton>',
  ].join("\n");
  expect(findLiterals("page.mdx", mdx)).toEqual([]);
});
