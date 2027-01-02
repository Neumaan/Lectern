import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("resolves guide links against the published docs collection", () => {
  const source = readFileSync(new URL("./HelpGuideList.astro", import.meta.url), "utf8");
  expect(source).toContain("getEntry(HELP_DOCS_COLLECTION, ref.id)");
  expect(source).toContain("if (!entry) throw new Error");
});
