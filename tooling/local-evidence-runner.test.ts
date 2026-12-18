import assert from "node:assert/strict";
import { release } from "node:os";
import { test, vi } from "vitest";
import {
  collectReports,
  combinedCoverage,
  comparisonBase,
  defaultSteps,
  formatEnvironment,
  loadCoverage,
  loadMutation,
  printScore,
  sourceChanges,
  spawnWithInheritedStdio,
  testCount,
  testedRevision,
  toolVersions,
  writeStdout,
} from "./local-evidence.ts";

type SpawnRun = NonNullable<Parameters<typeof collectReports>[1]>;

test("requires pnpm to launch evidence collection and runs all six gates", () => {
  let called = false;
  const noopRun: SpawnRun = () => {
    called = true;
    return { status: 0, signal: null };
  };
  assert.throws(() => collectReports({}, noopRun), {
    message: "Run evidence collection through pnpm verify:local.",
  });
  assert.equal(called, false);

  const calls: [string, string[], { stdio: string }][] = [];
  const run: SpawnRun = (command, args, options) => {
    calls.push([command, args, options]);
    return { status: 0, signal: null };
  };
  collectReports({ npm_execpath: "/tools/pnpm.mjs" }, run, "/custom/node");
  assert.deepEqual(calls[0], ["/custom/node", ["/tools/pnpm.mjs", "run", "quality"], { stdio: "inherit" }]);
  assert.deepEqual(
    calls.map(([, args]) => args.at(-1)),
    ["quality", "knip", "test:coverage", "test:mutation", "test:e2e", "test:ui"],
  );
  collectReports({ npm_execpath: "/tools/pnpm.cjs" }, run, "/custom/node");
  assert.deepEqual(calls[6], ["/custom/node", ["/tools/pnpm.cjs", "run", "quality"], { stdio: "inherit" }]);
});

test("runs direct pnpm executables and surfaces spawn errors, exit codes and signals", () => {
  const directCalls: [string, string[]][] = [];
  collectReports(
    { npm_execpath: "/usr/bin/pnpm" },
    (command, args) => {
      directCalls.push([command, args]);
      return { status: 0, signal: null };
    },
    "/custom/node",
  );
  assert.deepEqual(directCalls[0], ["/usr/bin/pnpm", ["run", "quality"]]);

  const spawnError = new Error("missing binary");
  assert.throws(
    () =>
      collectReports({ npm_execpath: "/usr/bin/pnpm" }, () => ({ error: spawnError, status: null, signal: null })),
    spawnError,
  );
  assert.throws(() => collectReports({ npm_execpath: "/usr/bin/pnpm" }, () => ({ status: 2, signal: null })), {
    message: "pnpm quality failed (2).",
  });
  assert.throws(
    () => collectReports({ npm_execpath: "/usr/bin/pnpm" }, () => ({ status: null, signal: "SIGTERM" })),
    { message: "pnpm quality failed (SIGTERM)." },
  );
});

test("collectReports uses the current node executable by default", () => {
  const calls: [string, string[], { stdio: string }][] = [];
  collectReports({ npm_execpath: "/tools/pnpm.mjs" }, (command, args, options) => {
    calls.push([command, args, options]);
    return { status: 0, signal: null };
  });
  assert.deepEqual(calls[0], [process.execPath, ["/tools/pnpm.mjs", "run", "quality"], { stdio: "inherit" }]);
  assert.equal(calls.length, 6);
});

test("spawns processes with inherited stdio", () => {
  const ok = spawnWithInheritedStdio(process.execPath, ["-e", "process.exit(0)"], { stdio: "inherit" });
  assert.equal(ok.status, 0);
  assert.equal(ok.error, undefined);
  const failed = spawnWithInheritedStdio(process.execPath, ["-e", "process.exit(3)"], { stdio: "inherit" });
  assert.equal(failed.status, 3);
});

test("formats platform details and writes to stdout", () => {
  assert.equal(formatEnvironment(), `${process.platform} ${process.arch} ${release()}`);
  const spy = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  try {
    writeStdout("evidence\n");
    assert.deepEqual(spy.mock.calls[0], ["evidence\n"]);
  } finally {
    spy.mockRestore();
  }
});

test("wires the production evidence steps", () => {
  assert.equal(defaultSteps.revision, testedRevision);
  assert.equal(defaultSteps.comparisonBase, comparisonBase);
  assert.equal(defaultSteps.collectReports, collectReports);
  assert.equal(defaultSteps.sourceChanges, sourceChanges);
  assert.equal(defaultSteps.mutationReport, loadMutation);
  assert.equal(defaultSteps.coverageReport, loadCoverage);
  assert.equal(defaultSteps.toolVersions, toolVersions);
  assert.equal(defaultSteps.combinedCoverage, combinedCoverage);
  assert.equal(defaultSteps.testCount, testCount);
  assert.equal(defaultSteps.environment, formatEnvironment);
  assert.equal(defaultSteps.write, writeStdout);
  assert.equal(defaultSteps.printScore, printScore);
});
