import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test, vi } from "vitest";
import { initTestRepository } from "../ci/test-repository.ts";
import { analyze, missingTests, run } from "./test-policy.ts";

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

test("F1 exempts test support modules and pure type-only catalog-types.ts", () => {
  const files = [
    "apps/api/src/tests/billing-helpers.ts",
    "apps/web/src/billing-change-test-helpers.tsx",
    "packages/billing/tests/plan-change-fixture.ts",
    "packages/billing/lib/catalog-types.ts",
    "packages/billing/lib/missing-logic.ts",
  ];
  assert.deepEqual(missingTests(files), ["packages/billing/lib/missing-logic.ts"]);
});

test("F2 requires a real assertion in each test", () => {
  const source = [
    'test("empty", () => {});',
    'test("constant", () => { expect(true).toBe(1); });',
    'test("behavior", () => { expect(value()).toBe(5); });',
    'test("Node assertion", () => { assert.equal(value(), 5); });',
  ].join("\n");
  const violations = analyze("value.test.ts", source);
  assert.deepEqual(
    violations.map(({ rule, line, message }) => `${rule}:${line}:${message}`),
    ["F2:2:Assert a value produced by the behavior under test.", "F2:1:Test has no behavior assertions."],
  );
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

test("run reports F1 and analysis errors without reading Astro files", () => {
  const messages: string[] = [];
  const readPaths: string[] = [];
  const status = run({
    files: () => ["a.ts", "a.test.ts", "b.ts", "page.astro"],
    read: (file) => {
      readPaths.push(file);
      return file === "a.ts" ? "// badCall();\n" : "export const ok = 1;\n";
    },
    write: (message) => messages.push(message),
  });
  assert.equal(status, 1);
  assert.deepEqual(readPaths, ["a.ts", "a.test.ts", "b.ts"]);
  assert.deepEqual(messages, [
    "b.ts:1: F1 error: Add the matching test file.\n",
    "page.astro:1: F1 error: Add the matching test file.\n",
    "a.ts:1: C2 error: Remove disabled code from this comment.\n",
  ]);
});

test("run returns 0 on clean input and writes to stderr by default", () => {
  const messages: string[] = [];
  const status = run({
    files: () => ["a.ts", "a.test.ts"],
    read: (file) =>
      file === "a.test.ts" ? 'test("ok", () => { assert.equal(1, 1); });\n' : "export const a = 1;\n",
    write: (message) => messages.push(message),
  });
  assert.equal(status, 0);
  assert.deepEqual(messages, []);

  const spy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    const failed = run({ files: () => ["missing.ts"], read: () => "" });
    assert.equal(failed, 1);
    assert.equal(spy.mock.calls[0]?.[0], "missing.ts:1: F1 error: Add the matching test file.\n");
  } finally {
    spy.mockRestore();
  }
});

test("CLI checks an isolated repository via import.meta.main", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-policy-cli-"));
  try {
    initTestRepository(root);
    writeFileSync(join(root, "ok.ts"), "export const ok = 1;\n");
    writeFileSync(join(root, "ok.test.ts"), 'test("ok", () => { expect(result()).toBe(1); });\n');
    const cli = spawnSync(process.execPath, [fileURLToPath(new URL("./test-policy.ts", import.meta.url))], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(cli.status, 0, cli.stderr);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
