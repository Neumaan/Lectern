import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { changedCheckOptions, changedCheckSteps, touchedPaths } from "./check-changed.ts";

const touched = [
  "tooling/ci/pr-checks.ts",
  "tests/fakes/r2-bucket-server.ts",
  ".github/workflows/ci.yml",
  "AGENTS.md",
  "package.json",
  "packages/db/migrations/0004_decks.sql",
];
const step = (steps: { label: string; args: string[] }[], label: string) =>
  steps.find((candidate) => candidate.label === label)?.args;

test("the changed check formats, lints and scans only the touched paths that pnpm check covers", () => {
  const steps = changedCheckSteps(touched, 4);
  expect(step(steps, "format")).toEqual([
    "node_modules/oxfmt/bin/oxfmt",
    "--check",
    "./tooling/ci/pr-checks.ts",
    "./tests/fakes/r2-bucket-server.ts",
    "./.github/workflows/ci.yml",
    "./package.json",
  ]);
  expect(step(steps, "lint")).toEqual([
    "node_modules/oxlint/bin/oxlint",
    "--type-aware",
    "--deny-warnings",
    "./tooling/ci/pr-checks.ts",
    "./tests/fakes/r2-bucket-server.ts",
  ]);
  expect(step(steps, "ast-grep")).toEqual([
    "node_modules/@ast-grep/cli/ast-grep",
    "scan",
    "./tooling/ci/pr-checks.ts",
    "./tests/fakes/r2-bucket-server.ts",
  ]);
});

test("the changed check runs the repo-wide quality policies and the tests related to the touched paths", () => {
  expect(changedCheckSteps(touched, 3).slice(3)).toEqual([
    { label: "complexity", args: ["tooling/policy/complexity.ts"] },
    { label: "test policy", args: ["tooling/policy/test-policy.ts"] },
    { label: "UI routes", args: ["config/ui-routes.ts"] },
    {
      label: "tests",
      args: [
        "node_modules/vitest/vitest.mjs",
        "related",
        "--run",
        "--passWithNoTests",
        "--maxWorkers=3",
        "--exclude=**/.stryker-tmp/**",
        "./tooling/ci/pr-checks.ts",
        "./tests/fakes/r2-bucket-server.ts",
        "./.github/workflows/ci.yml",
        "./AGENTS.md",
        "./packages/db/migrations/0004_decks.sql",
      ],
    },
  ]);
});

test("the changed check compares with stage on four workers unless a ref or a worker count is given", () => {
  expect(changedCheckOptions([])).toEqual({ ref: "stage", maxWorkers: 4 });
  expect(changedCheckOptions(["origin/stage"])).toEqual({ ref: "origin/stage", maxWorkers: 4 });
  expect(changedCheckOptions(["--maxWorkers=2", "main"])).toEqual({ ref: "main", maxWorkers: 2 });
  expect(() => changedCheckOptions(["--maxWorkers=0"])).toThrow(/maxWorkers/u);
  expect(() => changedCheckOptions(["--bail"])).toThrow(/--bail/u);
  expect(() => changedCheckOptions(["main", "stage"])).toThrow(/one ref/u);
});

test("the changed check reruns every test for the root package.json only when the lockfile changes too", () => {
  const related = (paths: string[]) => step(changedCheckSteps(paths, 4), "tests")?.slice(6);
  expect(related(["package.json", "tooling/ci/pr-checks.ts"])).toEqual(["./tooling/ci/pr-checks.ts"]);
  expect(related(["package.json", "pnpm-lock.yaml"])).toEqual(["./package.json", "./pnpm-lock.yaml"]);
  expect(related(["packages/db/package.json"])).toEqual(["./packages/db/package.json"]);
});

test("the changed check skips the path steps when no touched file needs them", () => {
  expect(changedCheckSteps(["AGENTS.md"], 4).map(({ label }) => label)).toEqual([
    "complexity",
    "test policy",
    "UI routes",
    "tests",
  ]);
});

test("the changed check runs the ast-grep rule tests when a rule, a rule test or the ast-grep config changes", () => {
  const labels = (paths: string[]) => changedCheckSteps(paths, 4).map(({ label }) => label);
  const ruleTests = {
    label: "ast-grep rules",
    args: ["node_modules/@ast-grep/cli/ast-grep", "test", "--skip-snapshot-tests"],
  };
  expect(changedCheckSteps(["config/ast-grep/rules/reference-directive.yml"], 4)).toContainEqual(ruleTests);
  expect(labels(["config/ast-grep/tests/reference-directive.yml"])).toContain("ast-grep rules");
  expect(labels(["sgconfig.yml"])).toContain("ast-grep rules");
  expect(labels(["tooling/ci/pr-checks.ts"])).not.toContain("ast-grep rules");
});

test("the touched paths are committed, staged, unstaged and untracked changes since the merge base, without deletions", async () => {
  const repo = await mkdtemp(join(tmpdir(), "slides-check-changed-"));
  onTestFinished(() => rm(repo, { recursive: true, force: true }));
  const config = ["-c", "user.name=T", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
  const git = (...args: string[]) => {
    const result = spawnSync("git", [...config, ...args], { cwd: repo, encoding: "utf8", timeout: 10_000 });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  };
  const write = (path: string, content: string) => writeFile(join(repo, path), content);
  git("init", "--quiet");
  await Promise.all(["kept.ts", "removed.ts", "edited.ts", "staged.ts"].map((path) => write(path, "1;\n")));
  git("add", ".");
  git("commit", "-qm", "Base");
  const base = git("rev-parse", "HEAD");
  await write("committed.ts", "1;\n");
  git("add", "committed.ts");
  git("rm", "-q", "removed.ts");
  git("commit", "-qm", "Head");
  await write("staged.ts", "2;\n");
  git("add", "staged.ts");
  await write("edited.ts", "2;\n");
  await write("untracked.ts", "1;\n");
  expect(touchedPaths(base, repo)).toEqual(["committed.ts", "edited.ts", "staged.ts", "untracked.ts"]);
});
