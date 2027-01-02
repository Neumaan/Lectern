import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("BrandMark renders the home brand link and mark SVG without literal copy", () => {
  const source = readFileSync(new URL("./BrandMark.astro", import.meta.url), "utf8");
  expect(findLiterals("BrandMark.astro", source)).toEqual([]);
  expect(source).toContain("APP_ROUTES.home");
  expect(source).toContain("site-brand-mark");
  expect(source).toContain("{brandLabel}");
});
