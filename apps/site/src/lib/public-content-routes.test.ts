import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { publicContentRoutes } from "./public-content-routes.ts";

test("removes unpublished legal, empty catalog, changelog, and 404 entries while retaining indexable URLs", async () => {
  const directory = await mkdtemp(join(tmpdir(), "site-sitemap-"));
  try {
    const sitemap = join(directory, "sitemap-0.xml");
    const retained = [
      "<url><loc>https://site.example.test/</loc></url>",
      "<url><loc>https://site.example.test/help/</loc></url>",
      "<url><loc>https://site.example.test/pricing/</loc></url>",
      "<url><loc>https://site.example.test/features/</loc></url>",
      "<url><loc>https://site.example.test/contact/</loc></url>",
    ];
    const removed = [
      "<url><loc>https://site.example.test/legal/terms/</loc></url>",
      "<url><loc>https://site.example.test/legal/privacy/</loc></url>",
      "<url><loc>https://site.example.test/legal/refunds/</loc></url>",
      "<url><loc>https://site.example.test/changelog/</loc></url>",
      "<url><loc>https://site.example.test/templates/</loc></url>",
      "<url><loc>https://site.example.test/templates/sample/</loc></url>",
      "<url><loc>https://site.example.test/examples/</loc></url>",
      "<url><loc>https://site.example.test/examples/sample/</loc></url>",
      "<url><loc>https://site.example.test/404/</loc></url>",
    ];
    await writeFile(sitemap, `<urlset>${retained.join("")}${removed.join("")}</urlset>`);
    await publicContentRoutes.hooks["astro:build:done"]({ dir: pathToFileURL(directory + sep) });
    expect(await readFile(sitemap, "utf8")).toBe(`<urlset>${retained.join("")}</urlset>`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("injects all public site routes", () => {
  const injected: string[] = [];
  publicContentRoutes.hooks["astro:config:setup"]({
    injectRoute: ({ pattern }) => {
      injected.push(pattern);
    },
  });
  expect(injected).toEqual([
    "/",
    "/pricing",
    "/features",
    "/templates",
    "/templates/[slug]",
    "/examples",
    "/examples/[slug]",
    "/contact",
    "/legal/[slug]",
    "/changelog",
  ]);
});
