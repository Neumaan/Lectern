import assert from "node:assert/strict";
import { test } from "vitest";
import { changedArm, changedLines, isChangedSource, isExcludedSource, mutationScore } from "./local-evidence.ts";

const positiveSources = [
  "apps/web/src/main.tsx",
  "packages/example/src/index.ts",
  "tooling/evidence/local-evidence.ts",
  "config/ui-routes.ts",
  "apps/api/src/index.mts",
  "apps/api/src/index.cts",
  "apps/web/vite.config.js",
  "apps/web/src/main.jsx",
  "apps/web/src/main.mjs",
  "apps/web/src/main.cjs",
  "playwright.config.ts",
  "tests/playwright/setup.ts",
  "apps/web/nested/deep/file.test.ts",
];

const negativeSources = [
  "apps/web/src/main",
  "app/web/src/main.ts",
  "test/smoke.ts",
  "src/index.ts",
  "apps/web/src/main.json",
  "apps/web/src/main.tsx2",
  "apps/web/src/main.t",
  "apps/web/src/main.ms",
  "playwright.config.mjs",
  "playwright.other.ts",
  "xplaywright.config.ts",
  "/apps/web/src/main.ts",
  "apps/web/src/main.ts/extra",
  "docs/readme.md",
];

const positiveExclusions = [
  "node_modules/pkg/index.js",
  "apps/web/node_modules/pkg/index.js",
  "dist/index.js",
  "apps/web/dist/index.js",
  "coverage/index.js",
  "vendor/index.js",
  "tooling/.astro/index.js",
  "tooling/.turbo/index.js",
  "tooling/a.d.ts",
  "tooling/a.d.mts",
  "tooling/a.d.cts",
  "tooling/a.test.ts",
  "tooling/a.test.tsx",
  "tooling/a.test.js",
  "tooling/a.test.jsx",
  "tooling/a.test.mts",
  "tooling/a.test.cts",
  "tooling/a.test.mjs",
  "tooling/a.test.cjs",
  "tooling/a.spec.ts",
  "tooling/a.e2e.ts",
];

const negativeExclusions = [
  "tooling/a.ts",
  "my-node_modules/pkg/index.js",
  "mydist/index.js",
  "node_modules.ts",
  "dist",
  "tooling/.astro.ts",
  "tooling/a.astro",
  "tooling/a.test.ts.bak",
  "tooling/a.test.ts/extra",
  "tooling/a.spec",
  "docs/readme.md",
];

test("matches changed source paths in the workspace roots and playwright files", () => {
  for (const file of positiveSources) assert.equal(isChangedSource(file), true, file);
  for (const file of negativeSources) assert.equal(isChangedSource(file), false, file);
});

test("matches excluded generated directories and test or declaration suffixes", () => {
  for (const file of positiveExclusions) assert.equal(isExcludedSource(file), true, file);
  for (const file of negativeExclusions) assert.equal(isExcludedSource(file), false, file);
});

test("maps zero-context hunk headers to added line ranges", () => {
  const patch = "@@ -2,4 +2,0 @@\n@@ -10,0 +7,2 @@\n@@ -18 +14 @@\n";
  assert.deepEqual(changedLines(patch), [
    { start: 7, end: 8 },
    { start: 14, end: 14 },
  ]);
  assert.deepEqual(changedLines("@@ -1 +1,3 @@\ntext\nheader? no\n@@@ -1 +1 @@"), [{ start: 1, end: 3 }]);
  assert.deepEqual(changedLines("@@ -5,6 +6 @@"), [{ start: 6, end: 6 }]);
  assert.deepEqual(changedLines("@@ -x +1 @@\n@@ -1 +a @@\n@@ -1, +2 @@\nnot a hunk @@ -1 +3 @@"), []);
});

test("tallies mutation outcomes including runtime errors in insertion order", () => {
  const changed = [
    { file: "a.ts", lines: [{ start: 1, end: 1 }] },
    { file: "b.ts", lines: [{ start: 1, end: 1 }] },
  ];
  const report = {
    files: {
      "a.ts": { mutants: [{ status: "RuntimeError" as const }, { status: "Killed" as const }] },
      "b.ts": { mutants: [{ status: "Ignored" as const }] },
    },
  };
  const score = mutationScore(report, changed);
  assert.deepEqual(score.counts, {
    Killed: 1,
    Timeout: 0,
    Survived: 0,
    NoCoverage: 0,
    CompileError: 0,
    RuntimeError: 1,
    Ignored: 1,
  });
  assert.deepEqual(score.survivors, []);
  assert.deepEqual(score.reviewFlags, ["a.ts: RuntimeError", "b.ts: Ignored"]);
  assert.equal(score.passed, 1);
  assert.equal(score.total, 1);
  assert.deepEqual(mutationScore({ files: {} }, []), {
    passed: 0,
    total: 0,
    survivors: [],
    reviewFlags: [],
    noMutants: [],
    counts: { Killed: 0, Timeout: 0, Survived: 0, NoCoverage: 0, CompileError: 0, RuntimeError: 0, Ignored: 0 },
  });
});

const span = (start?: number, end?: number) => ({
  start: start === undefined ? {} : { line: start },
  end: end === undefined ? {} : { line: end },
});

test("detects changed arms at inclusive boundaries for both arms and condition lines", () => {
  const branch = { loc: span(5, 10), locations: [span(7, 8), span(9, 10)], type: "if" };
  assert.equal(changedArm(branch, span(7, 8), [{ start: 5, end: 5 }]), true);
  assert.equal(changedArm(branch, span(7, 8), [{ start: 6, end: 6 }]), true);
  assert.equal(changedArm(branch, span(7, 8), [{ start: 7, end: 7 }]), true);
  assert.equal(changedArm(branch, span(7, 8), [{ start: 8, end: 8 }]), true);
  assert.equal(changedArm(branch, span(7, 8), [{ start: 9, end: 9 }]), false);
  assert.equal(changedArm(branch, span(9, 10), [{ start: 9, end: 10 }]), true);
  assert.equal(changedArm(branch, span(9, 10), [{ start: 11, end: 11 }]), false);
  const multiple = { loc: span(5, 6), locations: [span(5, 6)], type: "cond" };
  assert.equal(
    changedArm(multiple, span(5, 6), [
      { start: 1, end: 1 },
      { start: 6, end: 6 },
    ]),
    true,
  );
});

test("handles missing branch positions without matching any change", () => {
  const missingStart = { loc: span(undefined, undefined), locations: [span(10, 10)] };
  assert.equal(changedArm(missingStart, span(10, 10), [{ start: 1, end: 1 }]), false);
  const missingEnd = { loc: span(10, 20), locations: [span(10, 20)] };
  assert.equal(changedArm(missingEnd, span(6, undefined), [{ start: 6, end: 6 }]), false);
  const missingFirstArm = { loc: span(5, 10), locations: [] };
  assert.equal(changedArm(missingFirstArm, span(undefined, 8), [{ start: 5, end: 5 }]), true);
  const fallbackFirstArm = { loc: span(5, 10), locations: [span(undefined, 8)] };
  assert.equal(changedArm(fallbackFirstArm, span(undefined, 8), [{ start: 5, end: 5 }]), true);
  assert.equal(changedArm(fallbackFirstArm, span(undefined, 8), [{ start: 6, end: 6 }]), false);
});

test("extends an if arm through its alternate range and falls back to the branch end", () => {
  const branch = { loc: span(5, 9), locations: [span(5, 5), span(12, 15)], type: "if" };
  assert.equal(changedArm(branch, span(5, 9), [{ start: 11, end: 11 }]), true);
  assert.equal(changedArm(branch, span(5, 9), [{ start: 12, end: 12 }]), false);
  const withoutAlternate = { loc: span(5, 9), locations: [span(5, 5)], type: "if" };
  assert.equal(changedArm(withoutAlternate, span(5, 9), [{ start: 9, end: 9 }]), true);
  assert.equal(changedArm(withoutAlternate, span(5, 9), [{ start: 10, end: 10 }]), false);
  assert.equal(changedArm(branch, span(5, 8), [{ start: 9, end: 9 }]), false);
  assert.equal(changedArm(branch, span(6, 9), [{ start: 11, end: 11 }]), false);
  assert.equal(changedArm({ ...branch, type: "cond" }, span(5, 9), [{ start: 10, end: 10 }]), false);
  assert.equal(
    changedArm({ loc: span(5, 9), locations: [span(5, 5), span(20, 25)] }, span(5, 9), [{ start: 10, end: 10 }]),
    false,
  );
});
