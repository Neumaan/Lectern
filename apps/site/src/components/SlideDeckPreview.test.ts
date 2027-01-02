import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("SlideDeckPreview renders shared preview controls and thumbnails without literal copy", () => {
  const source = readFileSync(new URL("./SlideDeckPreview.astro", import.meta.url), "utf8");
  expect(findLiterals("SlideDeckPreview.astro", source)).toEqual([]);
  expect(source).toContain("data-slide-preview");
  expect(source).toContain("SLIDE_PREVIEW_COPY");
  expect(source).toContain("data-slide-thumb");
});
