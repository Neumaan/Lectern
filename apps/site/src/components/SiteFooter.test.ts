import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("SiteFooter delegates copy and grouping to site-shell-copy with zero template literals", () => {
  const source = readFileSync(new URL("./SiteFooter.astro", import.meta.url), "utf8");
  expect(findLiterals("SiteFooter.astro", source)).toEqual([]);
  expect(source).toContain("resolveFooterGroups");
  expect(source).toContain("bookletStyle(panelCount)");
  expect(source).toContain("BOOKLET_TURN_HEADING");
});
