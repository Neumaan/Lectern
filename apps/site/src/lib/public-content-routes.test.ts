import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { publicContentRoutes } from "./public-content-routes.ts";

test("removes unpublished legal entries while retaining other URLs", async () => {
  const directory = await mkdtemp(join(tmpdir(), "site-sitemap-"));
  try {
    const sitemap = join(directory, "sitemap-0.xml");
    const help = "<url><loc>https://site.example.test/help/</loc></url>";
    const legal = "<url><loc>https://site.example.test/legal/terms/</loc></url>";
    await writeFile(sitemap, `<urlset>${help}${legal}</urlset>`);
    await publicContentRoutes.hooks["astro:build:done"]({ dir: pathToFileURL(directory + sep) });
    expect(await readFile(sitemap, "utf8")).toBe(`<urlset>${help}</urlset>`);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
