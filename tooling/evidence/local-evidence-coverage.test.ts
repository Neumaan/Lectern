import assert from "node:assert/strict";
import { join } from "node:path";
import { test, vi } from "vitest";
import type { BranchReport, MutationReport } from "./evidence-schema.ts";
import { branchScore, combinedCoverage, mutationScore, printScore } from "./local-evidence.ts";

const range = { start: { line: 1 }, end: { line: 1 } };

test("tallies all mutation statuses and reports survivors and missing mutants", () => {
  const statuses = [
    "Killed",
    "Timeout",
    "Survived",
    "NoCoverage",
    "CompileError",
    "RuntimeError",
    "Ignored",
  ] as const;
  const mutants = statuses.map((status) => ({ status }));
  const report: MutationReport = {
    files: { "src/a.ts": { mutants }, "src/b.ts": { mutants: [] }, "src/c.ts": { mutants: [] } },
  };
  const changed = [
    { file: "src/a.ts", lines: [{ start: 1, end: 1 }] },
    { file: "src/b.ts", lines: [{ start: 1, end: 1 }] },
    { file: "src/missing.ts", lines: [{ start: 2, end: 2 }] },
  ];
  const score = mutationScore(report, changed);
  assert.equal(score.passed, 2);
  assert.equal(score.total, 4);
  assert.deepEqual(score.survivors, ["src/a.ts: Survived", "src/a.ts: NoCoverage"]);
  assert.deepEqual(score.reviewFlags, [
    "src/a.ts: Timeout",
    "src/a.ts: CompileError",
    "src/a.ts: RuntimeError",
    "src/a.ts: Ignored",
  ]);
  assert.deepEqual(score.noMutants, ["src/b.ts", "src/missing.ts"]);
  assert.deepEqual(score.counts, {
    Killed: 1,
    Timeout: 1,
    Survived: 1,
    NoCoverage: 1,
    CompileError: 1,
    RuntimeError: 1,
    Ignored: 1,
  });
});

test("rejects incomplete branch hit data by branch id", () => {
  const branchMap = { "7": { loc: range, locations: [range, range] } };
  assert.throws(() => branchScore({ branchMap, b: {} }, [{ start: 1, end: 1 }]), {
    message: "F5 coverage data is incomplete for branch 7.",
  });
  assert.throws(() => branchScore({ branchMap, b: { "7": [1] } }, [{ start: 1, end: 1 }]), {
    message: "F5 coverage data is incomplete for branch 7.",
  });
});

test("counts branch arms only when they are executed", () => {
  const sparse: number[] = new Array<number>(2);
  sparse[1] = 1;
  const file: BranchReport = {
    branchMap: { "0": { loc: range, locations: [range, range] } },
    b: { "0": sparse },
  };
  assert.deepEqual(branchScore(file, [{ start: 1, end: 1 }]), { passed: 1, total: 2 });
  const unhit: BranchReport = {
    branchMap: { "0": { loc: range, locations: [range, range] } },
    b: { "0": [0, 0] },
  };
  assert.deepEqual(branchScore(unhit, [{ start: 1, end: 1 }]), { passed: 0, total: 2 });
  assert.deepEqual(branchScore(file, [{ start: 9, end: 9 }]), { passed: 0, total: 0 });
});

test("combines branch coverage for changed files across absolute and relative keys", () => {
  const first: BranchReport = {
    branchMap: { "0": { loc: range, locations: [range, range] } },
    b: { "0": [1, 0] },
  };
  const second: BranchReport = {
    branchMap: { "0": { loc: range, locations: [range] } },
    b: { "0": [1] },
  };
  const report = {
    [join(process.cwd(), "tooling", "first.ts")]: first,
    "tooling/second.ts": second,
  };
  const changes = [
    { file: "tooling/first.ts", lines: [{ start: 1, end: 1 }] },
    { file: "tooling/second.ts", lines: [{ start: 1, end: 1 }] },
    { file: "tooling/empty.ts", lines: [] },
  ];
  assert.deepEqual(combinedCoverage(report, changes), { passed: 2, total: 3 });
});

test("fails when a changed file has no coverage entry", () => {
  assert.throws(() => combinedCoverage({}, [{ file: "tooling/missing.ts", lines: [{ start: 1, end: 1 }] }]), {
    message: "F5 coverage report is missing tooling/missing.ts.",
  });
});

test("prints no eligible items without changing the exit code", () => {
  const previous = process.exitCode;
  process.exitCode = 0;
  const lines: string[] = [];
  try {
    printScore("F5", "changed branch coverage", { passed: 0, total: 0 }, (line) => lines.push(line));
    assert.deepEqual(lines, ["F5 changed branch coverage: no eligible items in the diff.\n"]);
    assert.equal(process.exitCode, 0);
  } finally {
    process.exitCode = previous ?? 0;
  }
});

test("prints scores at and above the 90 percent floor without failing", () => {
  const previous = process.exitCode;
  process.exitCode = 0;
  const lines: string[] = [];
  try {
    printScore("F4", "changed-file mutation coverage", { passed: 90, total: 100 }, (line) => lines.push(line));
    printScore("F4", "changed-file mutation coverage", { passed: 100, total: 100 }, (line) => lines.push(line));
    assert.deepEqual(lines, [
      "F4 changed-file mutation coverage: 90.00% (90/100), minimum 90%.\n",
      "F4 changed-file mutation coverage: 100.00% (100/100), minimum 90%.\n",
    ]);
    assert.equal(process.exitCode, 0);
  } finally {
    process.exitCode = previous ?? 0;
  }
});

test("marks the run failed below 90 percent and formats fractional scores", () => {
  const previous = process.exitCode;
  process.exitCode = 0;
  const lines: string[] = [];
  try {
    printScore("F5", "changed branch coverage", { passed: 89, total: 100 }, (line) => lines.push(line));
    assert.equal(process.exitCode, 1);
    assert.equal(lines[0], "F5 changed branch coverage: 89.00% (89/100), minimum 90%.\n");
    process.exitCode = 0;
    printScore("F5", "fraction", { passed: 1, total: 3 }, (line) => lines.push(line));
    assert.equal(process.exitCode, 1);
    assert.equal(lines[1], "F5 fraction: 33.33% (1/3), minimum 90%.\n");
    process.exitCode = 0;
    printScore("F5", "boundary", { passed: 8999, total: 10000 }, (line) => lines.push(line));
    assert.equal(process.exitCode, 1);
    assert.equal(lines[2], "F5 boundary: 89.99% (8999/10000), minimum 90%.\n");
  } finally {
    process.exitCode = previous ?? 0;
  }
});

test("writes scores to stdout by default", () => {
  const previous = process.exitCode;
  process.exitCode = 0;
  const spy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    printScore("F5", "changed branch coverage", { passed: 1, total: 2 });
    assert.equal(spy.mock.calls[0]?.[0], "F5 changed branch coverage: 50.00% (1/2), minimum 90%.\n");
    assert.equal(process.exitCode, 1);
  } finally {
    spy.mockRestore();
    process.exitCode = previous ?? 0;
  }
});
