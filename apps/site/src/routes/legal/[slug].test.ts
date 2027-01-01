import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("dynamic legal route marks unapproved pages noindex and pagefind-ignored", () => {
  const source = readFileSync(new URL("./[slug].astro", import.meta.url), "utf8");
  expect(source).toContain("legalRobotsMeta");
  expect(source).toContain("data-pagefind-ignore");
  expect(source).toContain("<LegalDocumentView");
});
