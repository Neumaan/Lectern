import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { findLiterals } from "../template-copy.ts";

test("HomeFaq renders FAQ details rows with zero inline copy literals", () => {
  const source = readFileSync(new URL("./HomeFaq.astro", import.meta.url), "utf8");
  expect(findLiterals("HomeFaq.astro", source)).toEqual([]);
  expect(source).toContain('data-section="faq"');
  expect(source).toContain("item.question");
  expect(source).toContain("item.answer");
});
