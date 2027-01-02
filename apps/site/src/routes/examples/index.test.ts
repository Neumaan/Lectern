import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../../template-copy.ts";

test("examples index delegates missing-example notice and copy without inline template literals", () => {
  const source = readFileSync(new URL("./index.astro", import.meta.url), "utf8");
  expect(source).toContain("PRODUCTION_EXAMPLES");
  expect(source).toContain("initExamplesMissingNotice()");
  expect(findLiterals("index.astro", source)).toEqual([]);
});
