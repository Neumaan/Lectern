import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { initTestRepository } from "../ci/test-repository.ts";
import { branchScore, changedLines, mutationScore } from "./local-evidence.ts";

test("uses the added ranges from a zero-context Git diff", () => {
  const patch = "@@ -2,4 +2,0 @@\n@@ -10,0 +7,2 @@\n@@ -18 +14 @@\n";
  assert.deepEqual(changedLines(patch), [
    { start: 7, end: 8 },
    { start: 14, end: 14 },
  ]);
});

test("computes the mutation floor from changed files and lists survivors", () => {
  const changed = [{ file: "src/a.ts", lines: [{ start: 4, end: 4 }] }];
  const mutants = (["Killed", "Timeout", "Survived", "NoCoverage", "CompileError", "Ignored"] as const).map(
    (status) => ({ status }),
  );
  const score = mutationScore({ files: { "src/a.ts": { mutants }, "src/b.ts": { mutants: [] } } }, changed);
  assert.deepEqual(score, {
    passed: 2,
    total: 4,
    survivors: ["src/a.ts: Survived", "src/a.ts: NoCoverage"],
    reviewFlags: ["src/a.ts: Timeout", "src/a.ts: CompileError", "src/a.ts: Ignored"],
    noMutants: [],
    counts: { Killed: 1, Timeout: 1, Survived: 1, NoCoverage: 1, CompileError: 1, RuntimeError: 0, Ignored: 1 },
  });
});

test("reports changed files without mutants as explicit applicability without counting them as passed", () => {
  const changed = [
    { file: "packages/constants/index.ts", lines: [{ start: 1, end: 1 }] },
    { file: "packages/empty/index.ts", lines: [{ start: 1, end: 1 }] },
    { file: "src/a.ts", lines: [{ start: 4, end: 4 }] },
  ];
  const score = mutationScore(
    {
      files: {
        "packages/empty/index.ts": { mutants: [] },
        "src/a.ts": { mutants: [{ status: "Killed" }] },
      },
    },
    changed,
  );
  assert.equal(score.passed, 1);
  assert.equal(score.total, 1);
  assert.deepEqual(score.noMutants, ["packages/constants/index.ts", "packages/empty/index.ts"]);
});

test("changed branch bodies count individually and condition changes count both arms", () => {
  const range = (start: number, end: number) => ({ start: { line: start }, end: { line: end } });
  const file = {
    branchMap: { "0": { loc: range(4, 9), locations: [range(5, 6), range(8, 9)] } },
    b: { "0": [1, 0] },
  };
  assert.deepEqual(branchScore(file, [{ start: 8, end: 8 }]), { passed: 0, total: 1 });
  assert.deepEqual(branchScore(file, [{ start: 4, end: 4 }]), { passed: 1, total: 2 });
  assert.deepEqual(branchScore(file, [{ start: 10, end: 10 }]), { passed: 0, total: 0 });
});

function evidenceFixture(root: string, rename: boolean) {
  const git = (args: string[]) => {
    const result = spawnSync(
      "git",
      [
        "-c",
        "user.name=Slides Test",
        "-c",
        "user.email=slides@example.invalid",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
  };
  initTestRepository(root);
  mkdirSync(join(root, "tooling"));
  const original = join(root, "tooling", "fixture.ts");
  const source = rename ? join(root, "tooling", "renamed.ts") : original;
  writeFileSync(join(root, ".gitignore"), "coverage/\nreports/\n");
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      engines: { node: "26.15.1", pnpm: "12.29.0" },
      devDependencies: { typescript: "7.0.2", vitest: "5.1.2", "@stryker-mutator/core": "10.1.1" },
    }),
  );
  writeFileSync(original, "export const fixture = 1;\n");
  git(["add", "."]);
  git(["commit", "-qm", "Base"]);
  if (rename) git(["mv", original, source]);
  else writeFileSync(source, "export const fixture = 2;\n");
  git(["commit", "-qam", "Change fixture"]);
  mkdirSync(join(root, "coverage"));
  mkdirSync(join(root, "reports", "mutation"), { recursive: true });
  return source;
}

function writeEvidence(root: string, source: string, hits: number[], mutants: string[]) {
  const file = relative(root, source).replaceAll("\\", "/");
  const line = { start: { line: 1 }, end: { line: 1 } };
  writeFileSync(
    join(root, "coverage", "coverage-final.json"),
    JSON.stringify({
      [source]: { branchMap: { "0": { loc: line, locations: hits.map(() => line) } }, b: { "0": hits } },
    }),
  );
  const mutation = {
    files: { [file]: { mutants: mutants.map((status) => ({ status })) } },
    testFiles: { "tooling/fixture.test.ts": { tests: [{}, {}] } },
  };
  writeFileSync(join(root, "reports", "mutation", "mutation.json"), JSON.stringify(mutation));
}

const command = fileURLToPath(new URL("./local-evidence.ts", import.meta.url));

test("scores a pure rename and reports revision evidence metadata", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-evidence-"));
  try {
    const source = evidenceFixture(root, true);
    const wrongBase = spawnSync(process.execPath, [command, "--verify", "nonexistent-base"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(wrongBase.status, 1, wrongBase.stderr);
    assert.match(wrongBase.stderr, /nonexistent-base/u);

    const missing = spawnSync(process.execPath, [command, "HEAD~1"], { cwd: root, encoding: "utf8" });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /ENOENT:.*mutation\.json/u);

    writeEvidence(root, source, [0], ["Survived"]);
    const evidence = spawnSync(process.execPath, [command, "HEAD~1"], { cwd: root, encoding: "utf8" });
    assert.equal(evidence.status, 1, evidence.stderr);
    assert.match(evidence.stdout, /Revision [0-9a-f]{40}/u);
    assert.match(evidence.stdout, /Comparison base [0-9a-f]{40}/u);
    assert.match(evidence.stdout, /Environment (?:win32|linux)/u);
    assert.match(
      evidence.stdout,
      /Tool versions Node 26\.15\.1 .*TypeScript 7\.0\.2.*Vitest 5\.1\.2.*Stryker 10\.1\.1/u,
    );
    assert.match(evidence.stdout, /Source scope tooling\/renamed\.ts/u);
    assert.match(evidence.stdout, /Reports coverage\/coverage-final\.json, reports\/mutation\/mutation\.json/u);
    assert.match(evidence.stdout, /Tests 2/u);
    assert.match(evidence.stdout, /F4 changed-file mutation coverage: 0\.00%/u);
    assert.match(evidence.stdout, /F4 review tooling\/renamed\.ts: Survived/u);
    assert.match(evidence.stdout, /F5 changed branch coverage: no eligible items/u);
    assert.match(
      evidence.stdout,
      /Manual review required: F6 red\/green, F7 chronology, and survivor disposition \(PR notes\)\./u,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

test("refuses malformed reports and dirty revisions", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-evidence-"));
  try {
    const source = evidenceFixture(root, false);
    writeEvidence(root, source, [0], ["Survived"]);
    writeFileSync(join(root, "reports", "mutation", "mutation.json"), JSON.stringify({ files: [] }));
    const malformed = spawnSync(process.execPath, [command, "HEAD~1"], { cwd: root, encoding: "utf8" });
    assert.equal(malformed.status, 1, malformed.stderr);
    assert.match(malformed.stderr, /Invalid mutation report/u);

    writeFileSync(source, "export const fixture = 3;\n");
    const dirty = spawnSync(process.execPath, [command, "HEAD~1"], { cwd: root, encoding: "utf8" });
    assert.equal(dirty.status, 1, dirty.stderr);
    assert.match(dirty.stderr, /Commit or stash changes/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

test("accepts exactly 90 percent and rejects 89 percent branch and mutant counts", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-evidence-"));
  try {
    const source = evidenceFixture(root, false);
    const cases = [
      { status: 0, score: "90.00%", covered: 90 },
      { status: 1, score: "89.00%", covered: 89 },
    ];
    for (const { status, score, covered } of cases) {
      const hits = Array.from({ length: 100 }, (_, index) => Number(index < covered));
      const mutants = hits.map((hit) => (hit ? "Killed" : "NoCoverage"));
      writeEvidence(root, source, hits, mutants);
      const result = spawnSync(process.execPath, [command, "HEAD~1"], { cwd: root, encoding: "utf8" });
      assert.equal(result.status, status, result.stderr);
      assert.ok(result.stdout.includes(`F4 changed-file mutation coverage: ${score} (${covered}/100)`));
      assert.ok(result.stdout.includes(`F5 changed branch coverage: ${score} (${covered}/100)`));
      assert.ok(result.stdout.includes("NoCoverage="));
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);
