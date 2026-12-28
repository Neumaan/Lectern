import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished, test, vi } from "vitest";
import { gitFixture } from "./git-fixture.ts";
import { runPrCheck } from "./pr-checks.ts";

const script = fileURLToPath(new URL("./pr-checks.ts", import.meta.url));
// The Git fixtures create commits and refs, which can take more than the default timeout on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });
// The CLI sees only these variables. The revision test reads HEAD with them too, so a GIT_DIR
// from a hook cannot make the test and the CLI read different repositories.
const cliEnv = Object.fromEntries(
  ["PATH", "Path", "SystemRoot"].flatMap((name) =>
    process.env[name] === undefined ? [] : [[name, process.env[name]]],
  ),
);
async function run(command: string, extra: Record<string, string>, cwd = process.cwd(), args: string[] = []) {
  const folder = await mkdtemp(join(tmpdir(), "slides-pr-checks-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const summary = join(folder, "summary.md");
  const output = join(folder, "output.txt");
  const env = { ...cliEnv, GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output, ...extra };
  const reports: string[] = [];
  const status = runPrCheck(command, env, args, { cwd, write: (line) => reports.push(line) });
  return {
    status,
    output: reports.join(""),
    summary: existsSync(summary) ? await readFile(summary, "utf8") : "",
    outputs: existsSync(output) ? await readFile(output, "utf8") : "",
  };
}

test("the offline command fails the job and names the provider setting without its value", async () => {
  const result = await run("offline", { CLERK_SECRET_KEY: "synthetic-provider-value" });
  expect(result.status).toBe(1);
  expect(result.output).toBe("Offline CI rejects provider settings: CLERK_SECRET_KEY.\n");
  expect(result.summary).toBe("Offline CI rejects provider settings: CLERK_SECRET_KEY.\n");
  expect((await run("offline", {})).summary).toBe("Offline CI uses no provider settings or hosted Neon.\n");
});

test("the revision and verdict commands record the checked-out head in the job summary", async () => {
  const head = spawnSync("git", ["rev-parse", "HEAD"], {
    env: cliEnv,
    encoding: "utf8",
    timeout: 10_000,
  }).stdout.trim();
  const tested = await run("revision", { HEAD_SHA: head });
  expect(tested).toEqual({
    status: 0,
    output: `Tested revision ${head}.\n`,
    summary: `Tested revision ${head}.\n`,
    outputs: "",
  });
  const needs = JSON.stringify({ browser: { result: "failure" } });
  const verdict = await run("verdict", { HEAD_SHA: head, NEEDS_JSON: needs });
  expect(verdict.status).toBe(1);
  expect(verdict.summary).toBe(`Required checks failed for ${head}.\n- browser: failure\n`);
});

test("the CLI process exits with usage status for an unknown command", () => {
  const result = spawnSync(process.execPath, [script, "unknown"], {
    env: cliEnv,
    encoding: "utf8",
    timeout: 10_000,
  });
  expect(result.status).toBe(2);
  expect(result.stderr).toBe("Use offline, revision, verdict, select, size or nightly.\n");
});

test("the revision and verdict commands fail closed when a CI payload is absent", async () => {
  const revision = await run("revision", {});
  expect(revision.status).toBe(1);
  expect(revision.summary).toBe("Missing pull request head SHA.\n");
  const verdict = await run("verdict", {});
  expect(verdict.status).toBe(1);
  expect(verdict.summary).toBe("Required checks failed for unknown revision.\n");
});

const fixtureRepository = () => gitFixture("slides-select-");

test("the select command compares the pull request with its merge base and sets step outputs", async () => {
  const { repo, git, write } = await fixtureRepository();
  await write("apps/api/src/old-store.ts", 'import { createDatabase } from "@acme/db";\n');
  await write("apps/web/src/screen.tsx", "export const screen = 1;\n");
  git("add", ".");
  git("commit", "-qm", "Base");
  const base = git("rev-parse", "HEAD");
  git("rm", "-q", "apps/api/src/old-store.ts");
  await write("packages/db/migrations/0004_decks.sql", "CREATE TABLE app.deck ();\n");
  git("add", ".");
  git("commit", "-qm", "Head");
  const head = git("rev-parse", "HEAD");
  const report = [
    `Compatibility selection for ${head} against ${base}.`,
    "Postgres 18: selected",
    "- persistence: apps/api/src/old-store.ts",
    "- migration: packages/db/migrations/0004_decks.sql",
    "API changes: selected",
    "- API service: apps/api/src/old-store.ts",
  ].join("\n");
  expect(await run("select", { BASE_SHA: base, HEAD_SHA: head }, repo)).toEqual({
    status: 0,
    output: `${report}\n`,
    summary: `${report}\n`,
    outputs: "postgres=true\napi=true\n",
  });
  const unrelated = await run("select", { BASE_SHA: base, HEAD_SHA: base }, repo);
  expect(unrelated.outputs).toBe("postgres=false\napi=false\n");
  expect(unrelated.output).toBe(
    `Compatibility selection for ${base} against ${base}.\nPostgres 18: not selected\nAPI changes: not selected\n`,
  );
  expect((await run("select", { BASE_SHA: "", HEAD_SHA: head }, repo)).status).toBe(1);
});

test("the nightly command reads run history and tells later jobs whether to run", async () => {
  const folder = await mkdtemp(join(tmpdir(), "slides-nightly-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const history = join(folder, "runs.json");
  const sha = "97f01e2a5c3d4b6e8f9012345678901234567890";
  const passed = { id: 812, head_sha: sha, event: "schedule", status: "completed", conclusion: "success" };
  await writeFile(history, JSON.stringify({ total_count: 1, workflow_runs: [passed] }));
  const env = { HEAD_SHA: sha, RUN_ID: "900", HISTORY_FILE: history };
  const scheduled = await run("nightly", { ...env, EVENT_NAME: "schedule" });
  expect(scheduled.status).toBe(0);
  expect(scheduled.outputs).toBe("run=false\n");
  expect(scheduled.summary).toMatch(
    /^Nightly for \d{4}-\d{2}-\d{2} 02:00 Asia\/Kolkata skipped: run 812 already passed/u,
  );
  const manual = await run("nightly", { ...env, EVENT_NAME: "workflow_dispatch" });
  expect(manual.outputs).toBe("run=true\n");
  await writeFile(history, JSON.stringify({ workflow_runs: [{ ...passed, conclusion: "failure" }] }));
  expect((await run("nightly", { ...env, EVENT_NAME: "schedule" })).outputs).toBe("run=true\n");
  await writeFile(history, "{}");
  await expect(run("nightly", { ...env, EVENT_NAME: "schedule" })).rejects.toThrow("workflow_runs");
});

async function branchRepository() {
  const fixture = await fixtureRepository();
  await fixture.write("apps/api/src/store.ts", "one\ntwo\nthree\n");
  fixture.git("add", ".");
  fixture.git("commit", "-qm", "Base");
  fixture.git("branch", "-M", "stage");
  fixture.git("checkout", "-qb", "feature");
  return { ...fixture, base: fixture.git("rev-parse", "HEAD") };
}

test("the size command counts lines changed since the merge base with stage and lists the largest files", async () => {
  const { repo, git, write, base } = await branchRepository();
  await write("apps/api/src/store.ts", "one\n2\nthree\n");
  await write("apps/web/src/screen.tsx", "a\nb\nc\nd\n");
  git("add", ".");
  git("commit", "-qm", "Feature");
  git("checkout", "-q", "stage");
  await write("packages/later.ts", "x\n".repeat(900));
  git("add", ".");
  git("commit", "-qm", "Later stage work");
  git("checkout", "-q", "feature");
  const report = [
    `Changed lines against stage at ${base}: 6 of 400 allowed.`,
    "Largest files:",
    "- apps/web/src/screen.tsx: 4",
    "- apps/api/src/store.ts: 2",
  ].join("\n");
  expect(await run("size", {}, repo)).toEqual({
    status: 0,
    output: `${report}\n`,
    summary: `${report}\n`,
    outputs: "",
  });
});

test("the size command leaves out the lockfile, the OpenAPI baseline and files marked as generated", async () => {
  const { repo, git, write, base } = await branchRepository();
  await write(".gitattributes", "* text=auto eol=lf\nvendor/*.txt linguist-generated=true\n");
  await write("pnpm-lock.yaml", "lock\n".repeat(500));
  await write("docs/api/openapi-internal-baseline.json", "{}\n".repeat(500));
  await write("vendor/requirements.txt", "pin\n".repeat(500));
  await write("vendor/notes.md", "kept\n");
  git("add", ".");
  git("commit", "-qm", "Generated files");
  const report = [
    `Changed lines against stage at ${base}: 3 of 400 allowed.`,
    "Largest files:",
    "- .gitattributes: 2",
    "- vendor/notes.md: 1",
    "Generated files left out: docs/api/openapi-internal-baseline.json, pnpm-lock.yaml, vendor/requirements.txt.",
  ].join("\n");
  expect((await run("size", {}, repo)).output).toBe(`${report}\n`);
});

test("the size command fails above 400 changed lines and measures against a ref given as an argument", async () => {
  const { repo, git, write, base } = await branchRepository();
  await write("apps/api/src/large.ts", "x\n".repeat(400));
  git("add", ".");
  git("commit", "-qm", "Exactly at the limit");
  const atLimit = git("rev-parse", "HEAD");
  expect((await run("size", {}, repo)).status).toBe(0);
  await write("apps/api/src/extra.ts", "y\n");
  git("add", ".");
  git("commit", "-qm", "Over the limit");
  const over = await run("size", {}, repo);
  expect(over.status).toBe(1);
  expect(over.output).toBe(
    [
      `Changed lines against stage at ${base}: 401 of 400 allowed.`,
      "Largest files:",
      "- apps/api/src/large.ts: 400",
      "- apps/api/src/extra.ts: 1",
      "",
    ].join("\n"),
  );
  const fromRef = await run("size", {}, repo, [atLimit]);
  expect(fromRef).toEqual(expect.objectContaining({ status: 0 }));
  expect(fromRef.output).toBe(
    `Changed lines against ${atLimit} at ${atLimit}: 1 of 400 allowed.\nLargest files:\n- apps/api/src/extra.ts: 1\n`,
  );
});

test("the CLI reports usage without writing a summary when no command is given", async () => {
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  onTestFinished(() => stderr.mockRestore());
  expect(await run("", {})).toEqual({ status: 2, output: "", summary: "", outputs: "" });
  expect(runPrCheck(undefined, {})).toBe(2);
  const usage = "Use offline, revision, verdict, select, size or nightly.\n";
  expect(stderr.mock.calls).toEqual([[usage], [usage]]);
});

test("the nightly command fails closed without a revision and treats a missing event as scheduled", async () => {
  expect(await run("nightly", {})).toEqual({
    status: 1,
    output: "Missing nightly revision.\n",
    summary: "Missing nightly revision.\n",
    outputs: "",
  });
  const sha = "97f01e2a5c3d4b6e8f9012345678901234567890";
  await expect(run("nightly", { HEAD_SHA: sha })).rejects.toThrow(/ENOENT/u);
  const folder = await mkdtemp(join(tmpdir(), "slides-nightly-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const history = join(folder, "runs.json");
  const passed = { id: 812, head_sha: sha, event: "schedule", status: "completed", conclusion: "success" };
  await writeFile(history, JSON.stringify({ workflow_runs: [passed] }));
  expect((await run("nightly", { HEAD_SHA: sha, RUN_ID: "900", HISTORY_FILE: history })).outputs).toBe(
    "run=false\n",
  );
});

test("the size command counts a binary file as no lines and lists files of equal size by path", async () => {
  const { repo, git, write, base } = await branchRepository();
  await write("apps/web/src/b.ts", "b\n");
  await write("apps/web/src/a.ts", "a\n");
  await writeFile(join(repo, "apps/web/logo.png"), Buffer.from([0, 1, 2, 0, 255]));
  git("add", ".");
  git("commit", "-qm", "Equal files and an image");
  expect((await run("size", {}, repo)).output).toBe(
    [
      `Changed lines against stage at ${base}: 2 of 400 allowed.`,
      "Largest files:",
      "- apps/web/src/a.ts: 1",
      "- apps/web/src/b.ts: 1",
      "- apps/web/logo.png: 0",
      "",
    ].join("\n"),
  );
});
