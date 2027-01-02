import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../../template-copy.ts";

test("example detail route renders SlideDeckPreview and brief draft without inline copy literals", () => {
  const source = readFileSync(new URL("./[slug].astro", import.meta.url), "utf8");
  expect(source).toContain("exampleActionHref");
  expect(source).toContain("example-brief-draft");
  expect(source).toContain("SlideDeckPreview");
  expect(findLiterals("[slug].astro", source)).toEqual([]);
});
