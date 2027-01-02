import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("SiteHeader delegates navigation, labels, and attributes to site-shell-copy with zero template literals", () => {
  const source = readFileSync(new URL("./SiteHeader.astro", import.meta.url), "utf8");
  expect(findLiterals("SiteHeader.astro", source)).toEqual([]);
  expect(source).toContain("resolveHeaderItems");
  expect(source).toContain("MENU_HASPOPUP");
  expect(source).toContain("STORY_NAV_LABEL");
});
