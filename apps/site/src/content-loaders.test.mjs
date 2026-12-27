import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "astro";
import { mergePublicContent } from "@acme/config";
import { afterEach, expect, test, vi } from "vitest";
import { routeFrontmatter, siteTranslations } from "./content-loaders.ts";

afterEach(() => {
  vi.unstubAllEnvs();
});

const content = mergePublicContent({
  copy: { homeTitle: "Studio", homeDescription: "Start here.", helpTitle: "Support", helpDescription: "Ask us." },
});

test("site routes take their title and description from the copy", () => {
  expect(routeFrontmatter("index", content)).toEqual({ title: "Studio", description: "Start here." });
  expect(routeFrontmatter("help", content)).toEqual({ title: "Support", description: "Ask us." });
  expect(routeFrontmatter("guides/setup", content)).toEqual({});
});

test("the not-found text of Starlight comes from the copy", () => {
  const copy = mergePublicContent({ copy: { notFoundSiteMessage: "Nothing here." } });
  expect(siteTranslations(copy)).toEqual([{ id: "en", "404.text": "Nothing here." }]);
});

test("a rebuild with new copy does not reuse the cached page titles", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "slides-site-cache-"));
  const config = {
    root: join(import.meta.dirname, ".."),
    outDir: join(fixture, "dist"),
    cacheDir: join(fixture, "astro-cache"),
    vite: { cacheDir: join(fixture, "vite-cache") },
    logLevel: /** @type {const} */ ("silent"),
  };
  /** @param {string} homeTitle */
  const buildWithTitle = async (homeTitle) => {
    vi.stubEnv("APP_PROFILE", "local");
    vi.stubEnv(
      "PRODUCT_SETTINGS_JSON",
      JSON.stringify({
        appName: "Lectern",
        artifactTypes: [{ key: "slides", label: "Slides", available: true }],
        copy: { homeTitle },
      }),
    );
    try {
      await build(config);
    } finally {
      vi.unstubAllEnvs();
    }
    return readFile(join(fixture, "dist", "index.html"), "utf8");
  };
  try {
    expect(await buildWithTitle("First title")).toContain("<title>First title | Lectern</title>");
    expect(await buildWithTitle("Second title")).toContain("<title>Second title | Lectern</title>");
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
}, 120_000);
