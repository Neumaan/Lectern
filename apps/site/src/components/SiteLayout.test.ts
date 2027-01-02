import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("SiteLayout wires SEO, shell helpers, and runtime config refresh with zero template literals", () => {
  const source = readFileSync(new URL("./SiteLayout.astro", import.meta.url), "utf8");
  expect(findLiterals("SiteLayout.astro", source)).toEqual([]);
  expect(source).toContain("resolvePageMetadata");
  expect(source).toContain("resolveFooterHeadline");
  expect(source).toContain("initSiteShell");
  expect(source).toContain("refreshRuntimeConfig");
});
