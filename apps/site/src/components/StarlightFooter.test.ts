import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("keeps the documentation footer and adds its appearance control", () => {
  const source = readFileSync(new URL("./StarlightFooter.astro", import.meta.url), "utf8");
  expect(source).toContain("<Footer />");
  expect(source).toContain("<SiteThemeSwitch inFooter />");
});
