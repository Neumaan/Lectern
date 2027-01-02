import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("EmptyCatalogState renders shared empty catalog markup without literal copy", () => {
  const source = readFileSync(new URL("./EmptyCatalogState.astro", import.meta.url), "utf8");
  expect(findLiterals("EmptyCatalogState.astro", source)).toEqual([]);
  expect(source).toContain("catalog-empty-state");
  expect(source).toContain("APP_ROUTES.home");
  expect(source).toContain("PUBLIC_ROUTES.pricing");
});
