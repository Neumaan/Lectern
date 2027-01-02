import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("HomePricing renders pricing rows from pricingModel and locale with zero inline copy literals", () => {
  const source = readFileSync(new URL("./HomePricing.astro", import.meta.url), "utf8");
  expect(findLiterals("HomePricing.astro", source)).toEqual([]);
  expect(source).toContain("formatCreditsLabel(plan.monthlyCredits, locale)");
  expect(source).toContain("formatTaxIntervalMeta");
  expect(source).toContain("HOME_ROUTES.pricing");
});
