import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("SlidePreviewLink contains no literal copy and renders slide art with short title", () => {
  const source = readFileSync(new URL("./SlidePreviewLink.astro", import.meta.url), "utf8");
  expect(findLiterals("SlidePreviewLink.astro", source)).toEqual([]);
  expect(source).toContain("slideSkinStyle");
  expect(source).toContain("slide.shortTitle");
});
