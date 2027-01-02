import { join } from "node:path";
import { expect, test } from "vitest";
import {
  allNodes,
  childNodes,
  mdxAsAstro,
  nameOf,
  parseAstro,
  siteTemplates,
  stringValue,
} from "./template-ast.ts";

test("parses a template into nodes with source offsets and reports what it cannot parse", () => {
  const source = '---\nconst a = "x}y";\n---\n<p set:html={a} aria-label="é">{a}</p>';
  const { root, errors } = parseAstro(source);
  expect(errors).toEqual([]);
  const nodes = root ? allNodes(root) : [];
  const literals = nodes
    .filter(({ type }) => type === "Literal")
    .map(({ start, end }) => source.slice(start, end));
  expect(literals).toEqual(['"x}y"', '"é"']);
  expect(nodes.filter(({ type }) => type === "Literal").map(stringValue)).toEqual(["x}y", "é"]);
  const names = nodes.filter(({ type }) => type === "JSXAttribute").map((node) => nameOf(childNodes(node)[0]));
  expect(names).toEqual(["set:html", "aria-label"]);
  expect(parseAstro("<p>{open &&</p>").errors).toEqual(["parse error: Unexpected token"]);
});

test("leaves type syntax out of a node's children", () => {
  const { root } = parseAstro('---\ndeclare const dir: "ltr" | "rtl";\n---\n');
  const types = (root ? allNodes(root) : []).map(({ type }) => type);
  expect(types).toContain("VariableDeclarator");
  expect(types).not.toContain("TSUnionType");
  expect(types).not.toContain("Literal");
});

test("moves an MDX page's import and export lines into frontmatter", () => {
  const body = 'import { A } from "./a.ts";\n\nexport const b = 1;\n\n<A>{b}</A>\n';
  expect(mdxAsAstro(body)).toBe(
    '---\nimport { A } from "./a.ts";\nexport const b = 1;\n---\n\n\n\n\n<A>{b}</A>\n',
  );
});

test("lists the site's Astro templates and MDX pages", async () => {
  const files = (await siteTemplates(join(import.meta.dirname, ".."))).map((file) => file.replaceAll("\\", "/"));
  expect(files.toSorted()).toEqual([
    "guest/GuestUnavailable.astro",
    "src/components/BrandMark.astro",
    "src/components/EmptyCatalogState.astro",
    "src/components/HelpGuideList.astro",
    "src/components/HomeCapabilities.astro",
    "src/components/HomeFaq.astro",
    "src/components/HomeHeroCard.astro",
    "src/components/HomePricing.astro",
    "src/components/HomeStory.astro",
    "src/components/HomeStorySlideArt.astro",
    "src/components/LegalDocumentView.astro",
    "src/components/RuntimeHead.astro",
    "src/components/SiteFooter.astro",
    "src/components/SiteHeader.astro",
    "src/components/SiteLayout.astro",
    "src/components/SiteThemeSwitch.astro",
    "src/components/SlideDeckPreview.astro",
    "src/components/SlidePreviewLink.astro",
    "src/components/StarlightFooter.astro",
    "src/components/StarlightThemeProvider.astro",
    "src/components/ThemeToggleButton.astro",
    "src/components/WorkspaceLinks.astro",
    "src/content/docs/help.mdx",
    "src/routes/changelog.astro",
    "src/routes/contact.astro",
    "src/routes/examples/[slug].astro",
    "src/routes/examples/index.astro",
    "src/routes/features.astro",
    "src/routes/home.astro",
    "src/routes/legal/[slug].astro",
    "src/routes/pricing.astro",
    "src/routes/templates/[slug].astro",
    "src/routes/templates/index.astro",
  ]);
});
