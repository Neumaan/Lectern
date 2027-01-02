import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../../template-copy.ts";

test("template detail route filters public templates and uses SlideDeckPreview without inline copy literals", () => {
  const source = readFileSync(new URL("./[slug].astro", import.meta.url), "utf8");
  expect(source).toContain("templateActionHref");
  expect(source).toContain("filterPublicStarterTemplates");
  expect(source).toContain("SlideDeckPreview");
  expect(findLiterals("[slug].astro", source)).toEqual([]);
});
