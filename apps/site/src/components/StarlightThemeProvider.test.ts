import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("StarlightThemeProvider uses the shared site-theme init script instead of Starlight's provider", () => {
  const source = readFileSync(new URL("./StarlightThemeProvider.astro", import.meta.url), "utf8");
  expect(source).toContain("buildThemeInitScript");
  expect(source).not.toContain("starlight-theme");
});
