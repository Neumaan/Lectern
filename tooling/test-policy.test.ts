import assert from "node:assert/strict";
import { test } from "vitest";
import { analyze, missingTests } from "./test-policy.ts";

test("C2 distinguishes disabled statements from prose and marked examples", () => {
  const text = "// Preserve the original order.\n// refreshCache();\n/** @example\n * refreshCache();\n */";
  assert.deepEqual(
    analyze("cache.ts", text).map(({ rule, line }) => [rule, line]),
    [["C2", 2]],
  );
});

test("F1 pairs source files with tests and accepts declaration files", () => {
  const files = ["src/button.tsx", "src/button.test.ts", "src/types.d.ts", "src/page.astro"];
  assert.deepEqual(missingTests(files), ["src/page.astro"]);
});

test("F1 matches private package source to tests that mirror its path", () => {
  const files = [
    "packages/example/index.ts",
    "packages/example/lib/format.ts",
    "packages/example/lib/unused.ts",
    "packages/example/tests/index.test.ts",
    "packages/example/tests/lib/format.test.ts",
  ];
  assert.deepEqual(missingTests(files), ["packages/example/lib/unused.ts"]);
});

test("F2 requires a real assertion in each test", () => {
  const source = [
    'test("empty", () => {});',
    'test("constant", () => { expect(true).toBe(true); });',
    'test("behavior", () => { expect(value()).toBe(5); });',
    'test("Node assertion", () => { assert.equal(value(), 5); });',
  ].join("\n");
  const violations = analyze("value.test.ts", source);
  assert.deepEqual(new Set(violations.map(({ rule, line }) => `${rule}:${line}`)), new Set(["F2:1", "F2:2"]));
});

test("F3 rejects snapshots on their own and first-party module mocks", () => {
  const source = [
    'vi.mock("./value.ts", () => ({}));',
    'test("snapshot", () => { expect(value()).toMatchSnapshot(); });',
    'test("behavior", () => { expect(value()).toMatchSnapshot(); expect(value()).toBe(5); });',
  ].join("\n");
  assert.deepEqual(
    analyze("value.test.ts", source).map(({ rule, line }) => [rule, line]),
    [
      ["F3", 1],
      ["F3", 2],
    ],
  );
});
