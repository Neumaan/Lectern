import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("pricing route uses locale-aware catalog model and toggle script without inline template literals", () => {
  const source = readFileSync(new URL("./pricing.astro", import.meta.url), "utf8");
  expect(source).toContain("buildPricingPageModel(");
  expect(source).toContain("pricingCardView(");
  expect(source).toContain("initPricingToggle()");
  expect(findLiterals("pricing.astro", source)).toEqual([]);
});
