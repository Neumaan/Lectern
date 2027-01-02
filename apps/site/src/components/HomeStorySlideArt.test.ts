import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("HomeStorySlideArt renders shared slide artwork and story meta blocks without literal copy", () => {
  const source = readFileSync(new URL("./HomeStorySlideArt.astro", import.meta.url), "utf8");
  expect(findLiterals("HomeStorySlideArt.astro", source)).toEqual([]);
  expect(source).toContain("HOME_UI_COPY.aiTagLabel");
  expect(source).toContain("HOME_UI_COPY.versionSavedLabel");
  expect(source).toContain("SAMPLE_GUEST_COMMENT");
  expect(source).toContain("SAMPLE_EXPORT_FORMATS");
});
