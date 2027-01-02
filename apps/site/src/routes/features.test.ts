import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("features route delegates copy and feature cards without inline template literals", () => {
  const source = readFileSync(new URL("./features.astro", import.meta.url), "utf8");
  expect(source).toContain("buildFeaturesPageModel(");
  expect(source).toContain("FEATURES_PAGE_COPY");
  expect(findLiterals("features.astro", source)).toEqual([]);
});
