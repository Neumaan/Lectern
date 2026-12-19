import assert from "node:assert/strict";
import { test } from "vitest";
import { analyze, missingTests } from "./test-policy.ts";

test("F1 recognizes extensions, anchors, and package paths accurately", () => {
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
    "src/g.d.ts.mts",
    "src/h.test.js/bar.ts",
    "src/untested",
    "src/untested.ts",
    "apps/packages/core/x.ts",
    "apps/packages/core/tests/x.test.ts",
    "packages/core/entry.ts",
    "packages/core/tests/entry.test.ts",
    "packages/core/lib/helper.ts",
    "packages/core/tests/lib/helper.test.ts",
    "packages/core/lib/orphan.ts",
    "playwright.config.ts",
    "tests/playwright/playwright.config.test.ts",
    "xtests/playwright/playwright.config.test.ts",
    "tests/playwright/playwright.config.ts",
  ];
  assert.deepEqual(missingTests(files), [
    "src/g.d.ts.mts",
    "src/h.test.js/bar.ts",
    "src/untested.ts",
    "apps/packages/core/x.ts",
    "packages/core/lib/orphan.ts",
    "tests/playwright/playwright.config.ts",
  ]);
});

test("C2 ignores empty, labeled, non-calling expressions and @example comments", () => {
  const text = [
    "/*   */",
    "// ;",
    "// label: ;",
    "// ; label: ;",
    "// plainIdentifier;",
    "// 1 + 2;",
    "/* @example\nclass A { static x = go(); }\n */",
    "/* Intro docs\n * @example\n * class B { static y = go(); }\n */",
    "export const clean = 1;",
  ].join("\n");
  assert.deepEqual(analyze("clean.ts", text), []);
  assert.deepEqual(
    analyze(
      "bad.ts",
      "/* 'note @example'; midLine(); */\n/* 'a\\n';\n * @example\n * class C { static z = go(); }\n */",
    ).map(({ rule, line }) => [rule, line]),
    [["C2", 1]],
  );
});

test("C2 flags disabled statements in function-body and module-top-level comments", () => {
  const tsText = [
    "// new Runner();",
    "// count = 2;",
    "// count++;",
    "// await loadData();",
    "// const hidden: number = 1;",
    "// return 1;",
    "// ; return 1;",
    '// ; import { x } from "./other.ts";',
    "/*\n *fn(a() * b());\n */",
  ].join("\n");
  assert.deepEqual(
    analyze("disabled.ts", tsText).map(({ rule, line, message }) => [rule, line, message]),
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map((line) => ["C2", line, "Remove disabled code from this comment."]),
  );
  assert.deepEqual(
    analyze("panel.tsx", "// <Panel />;").map(({ rule, line }) => [rule, line]),
    [["C2", 1]],
  );
});

test("F2 and F3 enforce anchors and exact mock prefixes", () => {
  const source = [
    'vi.mock("astro:content", () => ({}));',
    'vi.mock("pkg/../rel", () => ({}));',
    'myvi.mock("./rel.ts", () => ({}));',
    'vi.mocked("./rel.ts");',
    'my.mock.module("./rel.ts");',
    'mock.module.extra("./rel.ts");',
    'jest.doMock("../local.ts", () => ({}));',
    'mock.module("@acme/logger", () => ({}));',
    'vi.mock("@slides/web", () => ({}));',
    'vi["mock"]("./rel.ts", () => ({}));',
    'test.sequential("inline", () => { expect(1).toMatchInlineSnapshot("1"); });',
    'test("file snap", () => { expect(1).toMatchFileSnapshot("a.snap"); });',
    'test("non snap", () => { expect(1).toMatchSnapshotNow(); });',
  ].join("\n");
  assert.deepEqual(
    analyze("mocks.test.ts", source).map(({ rule, line, message }) => [rule, line, message]),
    [
      ["F3", 7, "Use the real first-party module in the test."],
      ["F3", 8, "Use the real first-party module in the test."],
      ["F3", 9, "Use the real first-party module in the test."],
      ["F3", 10, "Use the real first-party module in the test."],
      ["F3", 11, "Add an assertion beyond the snapshot."],
      ["F3", 12, "Add an assertion beyond the snapshot."],
    ],
  );
});

test("F2 inspects variant test runners, assertion chains and body shapes", () => {
  const source = [
    'it("function body", function () { assert(value); });',
    'test.each([1])("not", () => { expect(1).not.toBe(2); });',
    'test.for([1])("resolves", async () => { await expect(Promise.resolve(1)).resolves.toBe(1); });',
    'test.concurrent("rejects", async () => { await expect(Promise.reject(1)).rejects.toBe(1); });',
    'test("false and string", () => { expect(false).toBe(false); expect("true").toBe("true"); expect(); });',
    'test("arrow expr", () => expect(result()).toBe(1));',
    'my.test("not a test", () => {});',
    'test.only("anchored", () => {});',
    'test("missing body");',
    'test("fake assert", () => { myassert.equal(1, 1); assertEqual(1, 1); my.expect(1).toBe(1); });',
    'test("this call", () => { this.run(); });',
    'test("call callee", () => { makeExpect()(1); });',
  ].join("\n");
  assert.deepEqual(
    analyze("variants.test.ts", source).map(({ rule, line, message }) => [rule, line, message]),
    [
      ["F2", 5, "Assert a value produced by the behavior under test."],
      ["F2", 5, "Assert a value produced by the behavior under test."],
      ["F2", 10, "Test has no behavior assertions."],
      ["F2", 11, "Test has no behavior assertions."],
      ["F2", 12, "Test has no behavior assertions."],
    ],
  );
});

test("F2 rejects identical literal expectations without double-reporting true", () => {
  const source = [
    'test("false", () => { expect(false).toBe(false); });',
    'test("number", () => { expect(1).toBe(1); });',
    'test("equal", () => { expect("a").toEqual("a"); });',
    'test("strict", () => { expect(null).toStrictEqual(null); });',
    'test("undef", () => { expect(undefined).toBe(undefined); });',
    'test("true", () => { expect(true).toBe(true); });',
    'test("diff", () => { expect(1).toBe(2); });',
    'test("mixed", () => { expect(1).toBe("1"); });',
    'test("call", () => { expect(value()).toBe(1); });',
  ].join("\n");
  assert.deepEqual(
    analyze("tautology.test.ts", source).map(({ rule, line }) => [rule, line]),
    [
      ["F2", 1],
      ["F2", 2],
      ["F2", 3],
      ["F2", 4],
      ["F2", 5],
      ["F2", 6],
    ],
  );
});

test("F2 scopes assertions strictly to each test body range", () => {
  const source = [
    'test("first", () => {',
    "  expect(first()).toBe(1);",
    "});",
    'test("second", () => {});',
    'test("third", () => {',
    "  expect(third()).toBe(2);",
    "});",
  ].join("\n");
  assert.deepEqual(
    analyze("scoped.test.ts", source).map(({ rule, line }) => [rule, line]),
    [["F2", 4]],
  );
});

test("P1-TYPE-02 requires a real linked issue and written reason on suppressions", () => {
  const source = [
    "// @ts-ignore",
    "// @ts-expect-error missing reason",
    "// eslint-disable-next-line",
    "// oxlint-disable-next-line no-console",
    "// biome-ignore lint/suspicious/noExplicitAny: temporary",
    "// @ts-expect-error #42",
    "// eslint-disable https://github.com/org/repo/issues/7",
    "// oxlint-disable https:// upstream type",
    "// @ts-ignore https://x upstream type",
    "// @ts-expect-error #42 ok",
    "// biome-ignore lint/suspicious/noExplicitAny: #42",
    "// @ts-expect-error #42 upstream declaration",
    "// eslint-disable https://github.com/org/repo/issues/7 upstream bug",
    "// oxlint-disable-next-line no-console #12 CLI output",
    "// @ts-ignoreWord only",
  ].join("\n");
  assert.deepEqual(
    analyze("suppressions.ts", source).map(({ rule, line, message }) => [rule, line, message]),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((line) => [
      "P1-TYPE-02",
      line,
      "Include a linked issue and written reason on suppression comments.",
    ]),
  );
});
