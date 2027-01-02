import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the changelog links its page indexing metadata to the published entry list", () => {
  const source = readFileSync(new URL("./changelog.astro", import.meta.url), "utf8");
  expect(source).toContain("changelogHead(hasChangelogEntries)");
  expect(source).toContain("pagefind: hasChangelogEntries");
});
