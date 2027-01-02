import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("home route uses projectPublicContent, decomposed components, and zero inline copy literals", () => {
  const source = readFileSync(new URL("./home.astro", import.meta.url), "utf8");
  expect(findLiterals("home.astro", source)).toEqual([]);
  expect(source).toContain("projectPublicContent");
  expect(source).not.toContain("visibleMarketingContent");
  expect(source).not.toContain("Lectern");
  expect(source).not.toContain('"/help"');
  expect(source).not.toContain('"en-US"');
  expect(source).toContain("filterPublicStarterTemplates");
  expect(source).toContain("<HomeStory");
  expect(source).toContain("<HomeCapabilities");
  expect(source).toContain("<HomePricing");
  expect(source).toContain("<HomeFaq");
});
