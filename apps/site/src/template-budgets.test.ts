import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { siteTemplates } from "./template-ast.ts";
import { findBudgetGaps } from "./template-budgets.ts";

const siteRoot = join(import.meta.dirname, "..");

// ast-grep's safe-fetch-budget rule cannot read the `<script>` blocks of Astro templates, so this check does.
test("every safeFetch call in the site's templates passes a budget that is not a literal", async () => {
  for (const file of await siteTemplates(siteRoot)) {
    const source = await readFile(join(siteRoot, file), "utf8");
    expect({ file, gaps: findBudgetGaps(file, source) }).toEqual({ file, gaps: [] });
  }
});

const budgetCases: readonly (readonly [string, string, readonly string[]])[] = [
  ["no options", "safeFetch(url);", ["safeFetch(url) leaves out deadlineMs, maxAttempts"]],
  [
    "a member call without options",
    "http.safeFetch(url);",
    ["http.safeFetch(url) leaves out deadlineMs, maxAttempts"],
  ],
  [
    "local options without a deadline",
    "const options = { schema, maxAttempts: 1 };\nsafeFetch(url, options);",
    ["safeFetch(url, options) leaves out deadlineMs"],
  ],
  ["a budget in an MDX export", "export const budget = { ttlMs: 60_000 };", ["ttlMs: 60_000"]],
  [
    "no deadline",
    "safeFetch(url, { schema, maxAttempts: 1 });",
    ["safeFetch(url, { schema, maxAttempts: 1 }) leaves out deadlineMs"],
  ],
  ["a literal deadline", "safeFetch(url, { deadlineMs: 5000, maxAttempts: 1 });", ["deadlineMs: 5000"]],
  ["a literal attempt count", "safeFetch(url, { deadlineMs, maxAttempts: 3 });", ["maxAttempts: 3"]],
  [
    "a local budget without attempts",
    "const budget = { deadlineMs: limits.deadlineMs } as const;\nsafeFetch(url, { ...budget });",
    ["safeFetch(url, { ...budget }) leaves out maxAttempts"],
  ],
  [
    "a literal deadline in a local budget",
    "const budget = { deadlineMs: 30 * 1000, maxAttempts: 1 };",
    ["deadlineMs: 30 * 1000"],
  ],
];

describe("the budget check finds", () => {
  test.each(budgetCases)("%s", (_name, script, gaps) => {
    expect(findBudgetGaps("page.astro", `<script>\n${script}\n</script>`)).toEqual(gaps);
  });
});

test("the budget check accepts budgets from config, one attempt and spreads it cannot read", () => {
  const script = [
    "<script>",
    "declare const __DEADLINE_MS__: number;",
    "const readBudget = { deadlineMs: __DEADLINE_MS__, maxAttempts: 1 } as const;",
    "safeFetch(url, { schema, ...readBudget });",
    'safeFetch(url, { schema, ...limitsFor("http", limits) });',
    'http.safeFetch(url, { schema, ...limitsFor("http", limits) });',
    "http.fetch(url);",
    "safeFetch(url, { deadlineMs: config.deadlineMs, maxAttempts: config.maxAttempts });",
    "safeFetch(url, options);",
    "</script>",
  ].join("\n");
  expect(findBudgetGaps("page.astro", script)).toEqual([]);
});
