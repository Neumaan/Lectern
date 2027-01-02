import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("HomeHeroCard contains no literal copy and renders brief intro, phrases, and CTA", () => {
  const source = readFileSync(new URL("./HomeHeroCard.astro", import.meta.url), "utf8");
  expect(findLiterals("HomeHeroCard.astro", source)).toEqual([]);
  expect(source).toContain("SAMPLE_BRIEF_INTRO");
  expect(source).toContain("SAMPLE_PHRASES");
  expect(source).toContain("SAMPLE_BRIEF_OUTRO");
});
