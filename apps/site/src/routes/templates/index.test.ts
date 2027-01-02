import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../../template-copy.ts";

test("templates index uses public template catalog and filters without inline template literals", () => {
  const source = readFileSync(new URL("./index.astro", import.meta.url), "utf8");
  expect(source).toContain("filterPublicStarterTemplates(");
  expect(source).toContain("initTemplateFilters()");
  expect(findLiterals("index.astro", source)).toEqual([]);
});
