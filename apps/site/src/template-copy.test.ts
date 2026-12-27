import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { siteTemplates } from "./template-ast.ts";
import { findLiterals } from "./template-copy.ts";

const siteRoot = join(import.meta.dirname, "..");

// tsc and ast-grep read neither Astro nor MDX, so this check keeps copy out of the site's templates.
test("the site's Astro templates and MDX pages write no copy, language or origin of their own", async () => {
  for (const file of await siteTemplates(siteRoot)) {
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
  ["markup after a logical operator", "page.astro", "<div>{open && <p>Shown here</p>}</div>", ["Shown", "here"]],
  [
    "markup in both branches of a ternary",
    "page.astro",
    "<p>{open ? <b>Open now</b> : <i>Closed</i>}</p>",
    ["Open", "now", "Closed"],
  ],
  [
    "an attribute on markup in an expression",
    "page.astro",
    '<div>{logo && <img alt="Logo" />}</div>',
    ['alt="Logo"'],
  ],
  ["markup in an MDX expression", "page.mdx", "{open ? <b>Open now</b> : null}", ["Open", "now"]],
  [
    "a brace inside a string",
    "page.astro",
    '<p>{fallback ?? "Closing } brace"}</p><p>{label}</p>',
    ['"Closing } brace"'],
  ],
  ["a brace inside a frontmatter string", "page.astro", '---\nconst open = "{";\n---\n<p>Stray</p>', ["Stray"]],
  ["a string in a script", "page.astro", '<script>const note = "Saved";</script>', ['"Saved"']],
  [
    "copy a script writes",
    "page.astro",
    "<script>el.textContent = `Hello ${name}`;</script>",
    ["`Hello ${name}`"],
  ],
  [
    "an attribute value a script sets",
    "page.astro",
    '<script>el.setAttribute("aria-label", "Close");</script>',
    ['"Close"'],
  ],
  ["a template the parser rejects", "page.astro", "<p>{open &&</p>", ["parse error: Unexpected token"]],
];

describe("the copy check finds", () => {
  test.each(literalCases)("%s", (_name, file, source, literals) => {
    expect(findLiterals(file, source)).toEqual(literals);
  });
});

test("the copy check accepts expressions, protocol attributes, imports, types, styles and DOM names", () => {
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
    "<!-- A comment is not copy -->",
    "<style>.site-nav { display: flex }</style>",
    "<script>",
    'import { safeFetch } from "@acme/http";',
    'const title = document.querySelector(".site-title span");',
    'title?.setAttribute("data-state", copy["notFoundSiteMessage"]);',
    'applyTextMap("[data-config-copy]", "data-config-copy", copy);',
    'link.style.display = hidden ? "none" : "";',
    'function applyLocalization(direction: "ltr" | "rtl") {}',
    "</script></body></html>",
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
