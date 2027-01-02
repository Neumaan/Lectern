import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("HomeStory renders still and pinned story stages with zero inline copy literals", () => {
  const source = readFileSync(new URL("./HomeStory.astro", import.meta.url), "utf8");
  expect(findLiterals("HomeStory.astro", source)).toEqual([]);
  expect(source).toContain('data-story-mode="still"');
  expect(source).toContain("story-pinned-stage");
  expect(source).toContain("HOME_UI_COPY.aiTagLabel");
  expect(source).toContain("HomeStorySlideArt");
  expect(source).toContain("showVersionSaved");
});
