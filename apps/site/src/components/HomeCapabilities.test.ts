import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("HomeCapabilities renders theme dial and capability list with zero inline copy literals", () => {
  const source = readFileSync(new URL("./HomeCapabilities.astro", import.meta.url), "utf8");
  expect(findLiterals("HomeCapabilities.astro", source)).toEqual([]);
  expect(source).toContain("data-theme-preview");
  expect(source).toContain("data-theme-look");
  expect(source).toContain("HOME_CAPABILITIES");
  expect(source).toContain("SLIDE_STYLE_VARS.bg");
});
