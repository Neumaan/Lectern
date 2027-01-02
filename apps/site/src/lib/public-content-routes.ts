import { readFile, readdir, writeFile } from "node:fs/promises";
import type { AstroIntegration } from "astro";
import { CHANGELOG_PATH, hasChangelogEntries } from "./changelog.ts";
import { hasPublicExamples } from "./examples-catalog.ts";
import { LEGAL_PAGES, approvedLegalHrefs } from "./legal-pages.ts";
import { hasPublicTemplates } from "./templates-catalog.ts";

function isExcludedPathname(
  pathname: string,
  excludedExact: ReadonlySet<string>,
  excludedPrefixes: readonly string[],
): boolean {
  if (excludedExact.has(pathname)) return true;
  return excludedPrefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

async function excludeUnpublishedPages({ dir }: { dir: URL }) {
  const approved = approvedLegalHrefs();
  const excludedExact = new Set<string>([
    "/404",
    ...LEGAL_PAGES.filter(({ href }) => !approved.has(href)).map(({ href }) => href),
  ]);
  if (!hasChangelogEntries) excludedExact.add(CHANGELOG_PATH);
  const excludedPrefixes: string[] = [];
  if (!hasPublicTemplates()) excludedPrefixes.push("/templates");
  if (!hasPublicExamples()) excludedPrefixes.push("/examples");

  const sitemaps = (await readdir(dir)).filter((name) => /^sitemap-\d+\.xml$/u.test(name));
  for (const name of sitemaps) {
    const file = new URL(name, dir);
    const current = await readFile(file, "utf8");
    const filtered = current.replace(/<url><loc>([^<]+)<\/loc><\/url>/gu, (entry, loc: string) => {
      const pathname = URL.parse(loc)?.pathname.replace(/\/$/u, "");
      return pathname && isExcludedPathname(pathname, excludedExact, excludedPrefixes) ? "" : entry;
    });
    if (filtered !== current) await writeFile(file, filtered, "utf8");
  }
}

export const publicContentRoutes = {
  name: "site-public-content-routes",
  hooks: {
    "astro:config:setup": ({
      injectRoute,
    }: {
      injectRoute: (route: { pattern: string; entrypoint: URL }) => void;
    }) => {
      injectRoute({ pattern: "/", entrypoint: new URL("../routes/home.astro", import.meta.url) });
      injectRoute({ pattern: "/pricing", entrypoint: new URL("../routes/pricing.astro", import.meta.url) });
      injectRoute({ pattern: "/features", entrypoint: new URL("../routes/features.astro", import.meta.url) });
      injectRoute({
        pattern: "/templates",
        entrypoint: new URL("../routes/templates/index.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/templates/[slug]",
        entrypoint: new URL("../routes/templates/[slug].astro", import.meta.url),
      });
      injectRoute({
        pattern: "/examples",
        entrypoint: new URL("../routes/examples/index.astro", import.meta.url),
      });
      injectRoute({
        pattern: "/examples/[slug]",
        entrypoint: new URL("../routes/examples/[slug].astro", import.meta.url),
      });
      injectRoute({ pattern: "/contact", entrypoint: new URL("../routes/contact.astro", import.meta.url) });
      injectRoute({
        pattern: "/legal/[slug]",
        entrypoint: new URL("../routes/legal/[slug].astro", import.meta.url),
      });
      injectRoute({ pattern: CHANGELOG_PATH, entrypoint: new URL("../routes/changelog.astro", import.meta.url) });
    },
    "astro:build:done": excludeUnpublishedPages,
  },
} satisfies AstroIntegration;
