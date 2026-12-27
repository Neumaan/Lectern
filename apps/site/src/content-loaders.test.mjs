import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { build } from "astro";
import { mergeLocalization, mergePublicContent } from "@acme/config";
import { afterEach, expect, test, vi } from "vitest";
import { routeFrontmatter, siteTranslations } from "./content-loaders.ts";

const siteRoot = join(import.meta.dirname, "..");
const siteDist = join(siteRoot, "dist");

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

test("Starlight's strings that the copy owns come from it, under the site's language tag", () => {
  const copy = mergePublicContent({
    copy: { notFoundSiteMessage: "Nothing here." },
    navigation: { skipToContentLabel: "Skip ahead" },
    uiLabels: { next: "Onward", previous: "Back" },
  });
  const localization = mergeLocalization({ locale: "fr-CA" });
  expect(siteTranslations(copy, localization)).toEqual([
    {
      id: "fr-CA",
      "404.text": "Nothing here.",
      "skipLink.label": "Skip ahead",
      "page.nextLink": "Onward",
      "page.previousLink": "Back",
    },
  ]);
});

test("a rebuild with new copy does not reuse the cached page titles", async () => {
  // Astro sends prerender output outside cwd back to a shared .astro directory.
  await mkdir(siteDist, { recursive: true });
  const fixture = await mkdtemp(join(siteDist, "site-cache-test-"));
  const config = {
    root: siteRoot,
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
    const first = await buildWithTitle("First title");
    expect(first).toContain("<title>First title | Lectern</title>");
    // The default localization is en-US, left to right.
    expect(first).toMatch(/^<!DOCTYPE html><html lang="en-US" dir="ltr"/u);
    expect(await buildWithTitle("Second title")).toContain("<title>Second title | Lectern</title>");
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
}, 120_000);
