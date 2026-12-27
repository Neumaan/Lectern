import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, test, vi } from "vitest";
import { z } from "zod";
import { initTestRepository } from "../ci/test-repository.ts";
import {
  comparisonBase,
  git,
  loadCoverage,
  loadMutation,
  report,
  sourceChanges,
  testCount,
  testedRevision,
  toolVersions,
} from "./local-evidence.ts";

type GitRun = NonNullable<Parameters<typeof git>[1]>;
type ReadText = NonNullable<Parameters<typeof loadMutation>[0]>;

const diffArgs = ["--no-ext-diff", "--find-renames", "--diff-filter=AMR"];
let repo = "";

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "slides-ev-git-"));
  const cfg = ["-c", "user.name=T", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
  initTestRepository(repo);
  writeFileSync(join(repo, "a.txt"), "ok\n");
  assert.equal(spawnSync("git", ["add", "a.txt"], { cwd: repo }).status, 0);
  assert.equal(spawnSync("git", [...cfg, "commit", "-qm", "Base"], { cwd: repo }).status, 0);
  vi.stubEnv("GIT_DIR", join(repo, ".git"));
  vi.stubEnv("GIT_WORK_TREE", repo);
});

afterAll(() => {
  vi.unstubAllEnvs();
  if (repo) rmSync(repo, { recursive: true, force: true });
});

test("reads git output with utf8 and bounded buffering and surfaces failures", () => {
  const calls: { command: string; args: string[]; options: { encoding: string; maxBuffer: number } }[] = [];
  const run: GitRun = (command, args, options) => {
    calls.push({ command, args, options });
    return { status: 0, stderr: "", stdout: "out" };
  };
  assert.equal(git(["status"], run), "out");
  assert.deepEqual(calls, [
    { command: "git", args: ["status"], options: { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 } },
  ]);
  const failure = new Error("spawn failed");
  assert.throws(() => git(["status"], () => ({ status: 0, stderr: "ignored", stdout: "", error: failure })), {
    name: failure.name,
    message: failure.message,
  });
  assert.throws(() => git(["diff"], () => ({ status: 128, stderr: " bad \n", stdout: "" })), { message: "bad" });
  assert.throws(() => git(["diff"], () => ({ status: 1, stderr: "  \n", stdout: "" })), {
    message: "git diff failed.",
  });
  assert.throws(() => git(["pull"], () => ({ status: null, stderr: "", stdout: "" })), {
    message: "git pull failed.",
  });
  assert.match(git(["rev-parse", "HEAD"]), /^[0-9a-f]{40}/u);
});

test("reads added, modified and renamed source changes from git", () => {
  const calls: string[][] = [];
  const statusOutput = [
    "M",
    "tooling/m.ts",
    "R100",
    "tooling/old.ts",
    "tooling/new.ts",
    "A",
    "apps/web/src/a.tsx",
    "",
  ].join("\0");
  const run = (args: string[]) => {
    calls.push(args);
    return args.includes("--name-status") ? statusOutput : "@@ -1 +1 @@\n";
  };
  const changes = sourceChanges("base", "head", run);
  assert.deepEqual(
    changes.map(({ file }) => file),
    ["tooling/m.ts", "tooling/new.ts", "apps/web/src/a.tsx"],
  );
  assert.deepEqual(changes[0]?.lines, [{ start: 1, end: 1 }]);
  assert.deepEqual(calls[0], ["diff", ...diffArgs, "base", "head", "--name-status", "-z"]);
  assert.deepEqual(calls[1], ["diff", ...diffArgs, "base", "head", "--unified=0", "--", "tooling/m.ts"]);
  assert.deepEqual(calls[2], [
    "diff",
    ...diffArgs,
    "base",
    "head",
    "--unified=0",
    "--",
    "tooling/old.ts",
    "tooling/new.ts",
  ]);
  assert.equal(calls.length, 4);
});

test("skips deleted, non-source, test, dependency and declaration entries from git", () => {
  const calls: string[][] = [];
  const statusOutput = [
    "D",
    "docs/no.md",
    "M",
    "tooling/x.test.ts",
    "M",
    "packages/a/node_modules/a.ts",
    "M",
    "packages/a/src/types.d.ts",
    "",
  ].join("\0");
  const changes = sourceChanges("base", "head", (args) => {
    calls.push(args);
    return statusOutput;
  });
  assert.deepEqual(changes, []);
  assert.equal(calls.length, 1);
});

test("keeps empty source diffs and works with the default git reader", () => {
  const changes = sourceChanges("base", "head", (args) =>
    args.includes("--name-status") ? "M\0tooling/empty.ts\0" : "",
  );
  assert.deepEqual(changes, [{ file: "tooling/empty.ts", lines: [] }]);
  assert.deepEqual(sourceChanges("HEAD", "HEAD"), []);
});

test("rejects incomplete entries from the source diff stream", () => {
  for (const output of ["\0file.ts\0", "R100\0\0new.ts\0", "R100\0old.ts\0\0", "M\0\0"]) {
    assert.throws(() => sourceChanges("a", "b", (args) => (args.includes("--name-status") ? output : "")), {
      message: "Git returned an incomplete source diff entry.",
    });
  }
});

test("reads a clean HEAD revision and rejects dirty working trees", () => {
  const responses = [" abc \n", " \n"];
  const calls: string[][] = [];
  const read = (args: string[]) => {
    calls.push(args);
    return responses.shift() ?? "";
  };
  assert.equal(testedRevision(read), "abc");
  assert.deepEqual(calls, [
    ["rev-parse", "--verify", "HEAD"],
    ["status", "--porcelain"],
  ]);
  assert.throws(() => testedRevision((args) => (args[0] === "status" ? " M file\n" : "abc\n")), {
    message: "Commit or stash changes before scoring this revision.",
  });
});

test("parses schema-checked reports and names invalid files", () => {
  const calls: [string, "utf8"][] = [];
  const schema = z.object({ count: z.number() });
  const read: ReadText = (path, encoding) => {
    calls.push([path, encoding]);
    return '{"count":2}';
  };
  assert.deepEqual(report("some.json", schema, "sample", read), { count: 2 });
  assert.deepEqual(calls, [["some.json", "utf8"]]);
  assert.throws(() => report("bad.json", schema, "sample", () => '{"count":"two"}'), {
    message: "Invalid sample report at bad.json.",
  });
  assert.throws(() => report("bad.json", schema, "sample", () => "not json"), SyntaxError);
  const root = mkdtempSync(join(tmpdir(), "slides-report-"));
  try {
    const file = join(root, "report.json");
    writeFileSync(file, '{"count":3}');
    assert.deepEqual(report(file, schema, "temp"), { count: 3 });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("loads mutation and coverage reports from their fixed paths", () => {
  const reads: string[] = [];
  const capture =
    (body: string): ReadText =>
    (path, encoding) => {
      reads.push(`${path}:${encoding}`);
      return body;
    };
  assert.deepEqual(loadMutation(capture('{"files":{}}')), { files: {} });
  assert.deepEqual(loadCoverage(capture("{}")), {});
  assert.deepEqual(reads, ["reports/mutation/mutation.json:utf8", "coverage/coverage-final.json:utf8"]);
  assert.throws(() => loadMutation(() => '{"files":[]}'), {
    message: "Invalid mutation report at reports/mutation/mutation.json.",
  });
  assert.throws(() => loadCoverage(() => '{"x":1}'), {
    message: "Invalid coverage report at coverage/coverage-final.json.",
  });
});

test("formats tool versions from the manifest and marks missing tools unknown", () => {
  const calls: string[] = [];
  const read: ReadText = (path, encoding) => {
    calls.push(`${path}:${encoding}`);
    return JSON.stringify({
      engines: { node: "26.15.1", pnpm: "12.29.0" },
      devDependencies: { typescript: "7.0.2", vitest: "5.1.2", "@stryker-mutator/core": "10.1.1" },
    });
  };
  assert.equal(
    toolVersions(read),
    `Node 26.15.1 (running ${process.version}), pnpm 12.29.0, TypeScript 7.0.2, Vitest 5.1.2, Stryker 10.1.1`,
  );
  assert.deepEqual(calls, ["package.json:utf8"]);
  const partial = () => JSON.stringify({ engines: { node: "1", pnpm: "2" }, devDependencies: { vitest: "3" } });
  assert.equal(
    toolVersions(partial),
    `Node 1 (running ${process.version}), pnpm 2, TypeScript unknown, Vitest 3, Stryker unknown`,
  );
  assert.throws(() => toolVersions(() => '{"engines":{}}'), {
    message: "Invalid package manifest for tool versions.",
  });
  assert.match(toolVersions(), /^Node \S+ \(running .*pnpm 12\.29\.0, TypeScript 7\.1\.2, /u);
});

test("counts mutation test cases or reports unavailable data", () => {
  assert.equal(testCount({ files: {} }), "unavailable");
  assert.equal(testCount({ files: {}, testFiles: {} }), 0);
  assert.equal(
    testCount({ files: {}, testFiles: { "a.test.ts": { tests: [1, 2] }, "b.test.ts": { tests: [3] } } }),
    3,
  );
});

test("validates the git comparison base and preserves merge-base failures", () => {
  for (const base of [undefined, "", "-x"]) {
    const read = () => {
      throw new Error("should not read");
    };
    assert.throws(() => comparisonBase(base, "head", read), {
      message: "Provide a Git base, for example: pnpm verify:local origin/stage",
    });
  }
  const calls: string[][] = [];
  assert.equal(
    comparisonBase("origin/stage", "head", (args) => {
      calls.push(args);
      return " abc \n";
    }),
    "abc",
  );
  assert.deepEqual(calls, [["merge-base", "origin/stage", "head"]]);
  const cause = new Error("git boom");
  assert.throws(
    () =>
      comparisonBase("bad", "head", () => {
        throw cause;
      }),
    (error: unknown) =>
      error instanceof Error &&
      error.message === "Cannot find a common ancestor for Git base bad and head." &&
      error.cause === cause,
  );
  assert.equal(comparisonBase("HEAD", "HEAD"), git(["rev-parse", "HEAD"]).trim());
});
