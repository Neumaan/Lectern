import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("ThemeToggleButton exposes both theme labels via data attributes and defaults aria-pressed to false", () => {
  const source = readFileSync(new URL("./ThemeToggleButton.astro", import.meta.url), "utf8");
  expect(source).toContain("data-theme-toggle");
  expect(source).toContain("data-theme-light-label={LIGHT_MODE_LABEL}");
  expect(source).toContain("data-theme-dark-label={DARK_MODE_LABEL}");
  expect(source).toContain('aria-pressed="false"');
});
