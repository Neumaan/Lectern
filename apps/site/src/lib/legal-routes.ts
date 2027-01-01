import { readFile, readdir, writeFile } from "node:fs/promises";
import type { AstroIntegration } from "astro";
import { LEGAL_PAGES, approvedLegalHrefs } from "./legal-pages.ts";

async function excludeUnpublishedLegalPages({ dir }: { dir: URL }) {
  const approved = approvedLegalHrefs();
  const excluded = new Set<string>(LEGAL_PAGES.filter(({ href }) => !approved.has(href)).map(({ href }) => href));
  const sitemaps = (await readdir(dir)).filter((name) => /^sitemap-\d+\.xml$/u.test(name));
  for (const name of sitemaps) {
    const file = new URL(name, dir);
    const current = await readFile(file, "utf8");
    const filtered = current.replace(/<url><loc>([^<]+)<\/loc><\/url>/gu, (entry, loc: string) => {
      const pathname = URL.parse(loc)?.pathname.replace(/\/$/u, "");
      return pathname && excluded.has(pathname) ? "" : entry;
    });
    if (filtered !== current) await writeFile(file, filtered, "utf8");
  }
}

export const legalRoutes = {
  name: "site-legal-routes",
  hooks: {
    "astro:config:setup": ({ injectRoute }) => {
      injectRoute({
        pattern: "/legal/[slug]",
        entrypoint: new URL("../routes/legal/[slug].astro", import.meta.url),
      });
    },
    "astro:build:done": excludeUnpublishedLegalPages,
  },
} satisfies AstroIntegration;
