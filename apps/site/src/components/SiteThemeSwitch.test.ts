import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("renders a native button with a pressed state and hides it until its script runs", () => {
  const source = readFileSync(new URL("./SiteThemeSwitch.astro", import.meta.url), "utf8");
  expect(source).toMatch(/<button[\s\S]*type="button"[\s\S]*aria-pressed="false"[\s\S]*hidden/u);
});
