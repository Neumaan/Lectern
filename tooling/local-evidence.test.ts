import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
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
  const mutants = ["Killed", "Timeout", "Survived", "NoCoverage", "CompileError"].map((status) => ({ status }));
  const score = mutationScore({ files: { "src/a.ts": { mutants }, "src/b.ts": { mutants: [] } } }, changed);
  assert.deepEqual(score, { passed: 2, total: 4, survivors: ["src/a.ts: Survived", "src/a.ts: NoCoverage"] });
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

function evidenceFixture(root: string) {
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
  git(["init", "--quiet"]);
  mkdirSync(join(root, "tooling"));
  const original = join(root, "tooling", "fixture.ts");
  const source = join(root, "tooling", "renamed.ts");
  writeFileSync(join(root, ".gitignore"), "coverage/\nreports/\n");
  writeFileSync(original, "export const fixture = 1;\n");
  git(["add", "."]);
  git(["commit", "-qm", "Base"]);
  git(["mv", original, source]);
  git(["commit", "-qm", "Rename fixture"]);
  mkdirSync(join(root, "coverage"));
  mkdirSync(join(root, "reports", "mutation"), { recursive: true });
  const line = { start: { line: 1 }, end: { line: 1 } };
  writeFileSync(
    join(root, "coverage", "coverage-final.json"),
    JSON.stringify({ [source]: { branchMap: { "0": { loc: line, locations: [line] } }, b: { "0": [0] } } }),
  );
  const mutation = {
    files: { "tooling/renamed.ts": { mutants: [{ status: "Survived" }] } },
  };
  writeFileSync(join(root, "reports", "mutation", "mutation.json"), JSON.stringify(mutation));
  return source;
}

test("scores a pure rename and refuses malformed reports and dirty revisions", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-evidence-"));
  try {
    const source = evidenceFixture(root);
    const command = fileURLToPath(new URL("./local-evidence.ts", import.meta.url));
    const wrongBase = spawnSync(process.execPath, [command, "--verify", "nonexistent-base"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(wrongBase.status, 1, wrongBase.stderr);
    assert.match(wrongBase.stderr, /nonexistent-base/u);

    const evidence = spawnSync(process.execPath, [command, "HEAD~1"], { cwd: root, encoding: "utf8" });
    assert.equal(evidence.status, 1, evidence.stderr);
    assert.match(evidence.stdout, /F4 changed-file mutation coverage: 0\.00%/u);
    assert.match(evidence.stdout, /F4 review tooling\/renamed\.ts: Survived/u);
    assert.match(evidence.stdout, /F5 changed branch coverage: no eligible items/u);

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
