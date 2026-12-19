import assert from "node:assert/strict";
import { test } from "vitest";
import type { MutationReport } from "./evidence-schema.ts";
import { type defaultSteps, main } from "./local-evidence.ts";

type Steps = typeof defaultSteps;
type Call = { name: string; args: unknown[] };

const baseMutation: MutationReport = {
  files: { "tooling/a.ts": { mutants: [{ status: "Killed" }, { status: "Survived" }] } },
  testFiles: { "tooling/a.test.ts": { tests: [{}, {}] } },
};
const baseChanges = [{ file: "tooling/a.ts", lines: [{ start: 1, end: 1 }] }];
const zeroCounts = {
  Killed: 0,
  Timeout: 0,
  Survived: 0,
  NoCoverage: 0,
  CompileError: 0,
  RuntimeError: 0,
  Ignored: 0,
};

function createBaseSteps(record: (name: string, args: unknown[]) => void, writes: string[]): Steps {
  const step =
    <T extends unknown[], R>(name: string, fn: (...args: T) => R) =>
    (...args: T): R => {
      record(name, args);
      return fn(...args);
    };
  return {
    revision: step("revision", () => "head-1"),
    comparisonBase: step("comparisonBase", () => "merge-base"),
    collectReports: step("collectReports", () => undefined),
    sourceChanges: step("sourceChanges", () => baseChanges),
    mutationReport: step("mutationReport", () => baseMutation),
    coverageReport: step("coverageReport", () => ({})),
    toolVersions: step("toolVersions", () => "tool versions"),
    combinedCoverage: step("combinedCoverage", () => ({ passed: 2, total: 4 })),
    testCount: step("testCount", () => 2),
    environment: step("environment", () => "environment"),
    write: (text) => {
      writes.push(text);
    },
    printScore: step("printScore", () => undefined),
  };
}

function harness(overrides: Partial<Steps> = {}) {
  const writes: string[] = [];
  const calls: Call[] = [];
  const record = (name: string, args: unknown[]) => {
    calls.push({ name, args });
  };
  const base = createBaseSteps(record, writes);
  return { steps: { ...base, ...overrides }, writes, calls };
}

test("reports scores and mutation outcomes for the requested base", () => {
  const { steps, writes, calls } = harness();
  main(["origin/stage"], steps);
  assert.deepEqual(writes, [
    "Revision head-1\nComparison base merge-base\n",
    "Environment environment\n",
    "Tool versions tool versions\n",
    "Source scope tooling/a.ts\n",
    "Reports coverage/coverage-final.json, reports/mutation/mutation.json\n",
    "Tests 2\n",
    "F4 mutant outcomes Killed=1, Timeout=0, Survived=1, NoCoverage=0, CompileError=0, RuntimeError=0, Ignored=0\n",
    "F4 review tooling/a.ts: Survived\n",
    "Manual review required: F6 red/green, F7 chronology, and survivor disposition (PR notes).\n",
  ]);
  assert.deepEqual(
    calls.map(({ name }) => name),
    [
      "revision",
      "comparisonBase",
      "sourceChanges",
      "mutationReport",
      "coverageReport",
      "environment",
      "toolVersions",
      "testCount",
      "printScore",
      "combinedCoverage",
      "printScore",
    ],
  );
});

test("passes parsed reports and scores between injected steps", () => {
  const { steps, calls } = harness();
  main(["origin/stage"], steps);
  assert.deepEqual(calls.find(({ name }) => name === "comparisonBase")?.args, ["origin/stage", "head-1"]);
  assert.deepEqual(calls.find(({ name }) => name === "sourceChanges")?.args, ["merge-base", "head-1"]);
  assert.deepEqual(calls.find(({ name }) => name === "combinedCoverage")?.args, [{}, baseChanges]);
  assert.deepEqual(
    calls.filter(({ name }) => name === "printScore").map(({ args }) => args),
    [
      [
        "F4",
        "changed-file mutation coverage",
        {
          passed: 1,
          total: 2,
          survivors: ["tooling/a.ts: Survived"],
          reviewFlags: [],
          noMutants: [],
          counts: { ...zeroCounts, Killed: 1, Survived: 1 },
        },
      ],
      ["F5", "changed branch coverage", { passed: 2, total: 4 }],
    ],
  );
});

test("collects reports for --verify and accepts an unchanged tested revision", () => {
  const { steps, writes, calls } = harness();
  main(["--verify", "origin/stage"], steps);
  assert.deepEqual(calls.map(({ name }) => name).slice(0, 6), [
    "revision",
    "comparisonBase",
    "collectReports",
    "revision",
    "sourceChanges",
    "mutationReport",
  ]);
  assert.equal(calls.find(({ name }) => name === "comparisonBase")?.args[0], "origin/stage");
  assert.ok(writes.includes("Revision head-1\nComparison base merge-base\n"));
});

test("rejects a tested revision that changes during verification", () => {
  const { steps, calls } = harness();
  let count = 0;
  steps.revision = () => (++count === 1 ? "head-1" : "head-2");
  assert.throws(() => main(["--verify", "origin/stage"], steps), {
    message: "The tested revision changed while collecting reports.",
  });
  assert.equal(count, 2);
  assert.deepEqual(
    calls.map(({ name }) => name),
    ["comparisonBase", "collectReports"],
  );
});

test("passes an undefined base when --verify has no base argument", () => {
  const { steps, calls } = harness();
  main(["--verify"], steps);
  assert.deepEqual(calls.find(({ name }) => name === "comparisonBase")?.args, [undefined, "head-1"]);
});

test("handles changed files without mutants and unavailable test counts", () => {
  const { steps, writes, calls } = harness({
    sourceChanges: () => [{ file: "packages/missing/index.ts", lines: [{ start: 3, end: 3 }] }],
    mutationReport: () => ({ files: {} }),
    combinedCoverage: () => ({ passed: 0, total: 0 }),
    testCount: () => "unavailable",
  });
  main(["base"], steps);
  assert.ok(writes.includes("Source scope packages/missing/index.ts\n"));
  assert.ok(writes.includes("Tests unavailable\n"));
  assert.ok(
    writes.includes("F4 no mutants packages/missing/index.ts (applicability only; not proof of effectiveness)\n"),
  );
  const scored = calls.find(({ name }) => name === "printScore")?.args[2];
  assert.deepEqual(scored, {
    passed: 0,
    total: 0,
    survivors: [],
    reviewFlags: [],
    noMutants: ["packages/missing/index.ts"],
    counts: zeroCounts,
  });
});

test("prints none when no source changes are in scope", () => {
  const { steps, writes } = harness({
    sourceChanges: () => [],
    mutationReport: () => ({ files: {} }),
    combinedCoverage: () => ({ passed: 0, total: 0 }),
  });
  main(["base"], steps);
  assert.ok(writes.includes("Source scope none\n"));
  assert.ok(!writes.some((line) => line.startsWith("F4 no mutants")));
  assert.ok(!writes.some((line) => line.startsWith("F4 review")));
});

test("joins multiple changed source files in the scope line", () => {
  const { steps, writes } = harness({
    sourceChanges: () => [
      { file: "tooling/a.ts", lines: [{ start: 1, end: 1 }] },
      { file: "apps/web/src/b.tsx", lines: [{ start: 2, end: 2 }] },
    ],
  });
  main(["base"], steps);
  assert.ok(writes.includes("Source scope tooling/a.ts, apps/web/src/b.tsx\n"));
});

test("prints Timeout and RuntimeError mutants as F4 review lines without altering scoring", () => {
  const { steps, writes, calls } = harness({
    mutationReport: () => ({
      files: {
        "tooling/a.ts": {
          mutants: [{ status: "Killed" }, { status: "Timeout" }, { status: "RuntimeError" }],
        },
      },
    }),
  });
  main(["base"], steps);
  assert.ok(writes.includes("F4 review tooling/a.ts: Timeout\n"));
  assert.ok(writes.includes("F4 review tooling/a.ts: RuntimeError\n"));
  const scored = calls.find(({ name }) => name === "printScore")?.args[2];
  assert.deepEqual(scored, {
    passed: 2,
    total: 2,
    survivors: [],
    reviewFlags: ["tooling/a.ts: Timeout", "tooling/a.ts: RuntimeError"],
    noMutants: [],
    counts: { ...zeroCounts, Killed: 1, Timeout: 1, RuntimeError: 1 },
  });
});
