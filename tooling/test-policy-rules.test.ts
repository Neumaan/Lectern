import assert from "node:assert/strict";
import { test } from "vitest";
import { analyze, missingTests } from "./test-policy.ts";

test("F1 recognizes all script, test and declaration extensions across nested packages", () => {
  const files = [
    "src/a.mts",
    "src/a.test.mts",
    "src/b.cts",
    "src/b.spec.cts",
    "src/c.jsx",
    "src/c.e2e.jsx",
    "src/d.d.ts",
    "src/e.d.mts",
    "src/f.d.cts",
    "packages/core/entry.ts",
    "packages/core/tests/entry.test.ts",
    "packages/core/lib/helper.ts",
    "packages/core/tests/lib/helper.test.ts",
    "packages/core/lib/orphan.ts",
  ];
  assert.deepEqual(missingTests(files), ["packages/core/lib/orphan.ts"]);
});

test("C2 ignores empty, labeled, non-calling expressions and @example comments", () => {
  const text = [
    "/*   */",
    "// ;",
    "// label: ;",
    "// plainIdentifier;",
    "// 1 + 2;",
    "/* Intro docs\n * @example\n * const demo = runDemo();\n */",
    "export const clean = 1;",
  ].join("\n");
  assert.deepEqual(analyze("clean.ts", text), []);
});

test("C2 flags disabled statements in function-body and module-top-level comments", () => {
  const text = [
    "// new Runner();",
    "// count = 2;",
    "// count++;",
    "// await loadData();",
    "// <Panel />;",
    "// const hidden = 1;",
    '// import { x } from "./other.ts";',
    "/* * blocked();\n */",
  ].join("\n");
  assert.deepEqual(
    analyze("disabled.tsx", text).map(({ rule, line }) => [rule, line]),
    [
      ["C2", 1],
      ["C2", 2],
      ["C2", 3],
      ["C2", 4],
      ["C2", 5],
      ["C2", 6],
      ["C2", 7],
      ["C2", 8],
    ],
  );
});

test("F2 and F3 inspect variant test runners, assertion chains and mock calls", () => {
  const source = [
    'vi.mock("astro:content", () => ({}));',
    'jest.doMock("../local.ts", () => ({}));',
    'mock.module("@acme/logger", () => ({}));',
    'vi["mock"]("./rel.ts", () => ({}));',
    'it("function body", function () { assert(value); });',
    'test.each([1])("not", () => { expect(1).not.toBe(2); });',
    'test.for([1])("resolves", async () => { await expect(Promise.resolve(1)).resolves.toBe(1); });',
    'test.concurrent("rejects", async () => { await expect(Promise.reject(1)).rejects.toBe(1); });',
    'test.sequential("inline", () => { expect(1).toMatchInlineSnapshot("1"); });',
    'test("file snap", () => { expect(1).toMatchFileSnapshot("a.snap"); });',
    'test("false ok", () => { expect(false).toBe(false); });',
    'test("missing body");',
    'test("this call", () => { this.run(); });',
    'test("call callee", () => { makeExpect()(1); });',
  ].join("\n");
  assert.deepEqual(
    analyze("variants.test.ts", source).map(({ rule, line }) => [rule, line]),
    [
      ["F3", 2],
      ["F3", 3],
      ["F3", 4],
      ["F3", 9],
      ["F3", 10],
      ["F2", 13],
      ["F2", 14],
    ],
  );
});

test("F2 scopes assertions strictly to each test body range", () => {
  const source = [
    'test("first", () => {',
    "  expect(1).toBe(1);",
    "});",
    'test("second", () => {});',
    'test("third", () => {',
    "  expect(2).toBe(2);",
    "});",
  ].join("\n");
  assert.deepEqual(
    analyze("scoped.test.ts", source).map(({ rule, line }) => [rule, line]),
    [["F2", 4]],
  );
});
