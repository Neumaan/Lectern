import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished, test } from "vitest";

const script = fileURLToPath(new URL("./pr-checks.ts", import.meta.url));
async function run(command: string, extra: Record<string, string>, cwd = process.cwd()) {
  const folder = await mkdtemp(join(tmpdir(), "slides-pr-checks-"));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  const summary = join(folder, "summary.md");
  const output = join(folder, "output.txt");
  const base = Object.fromEntries(
    ["PATH", "Path", "SystemRoot"].flatMap((name) =>
      process.env[name] === undefined ? [] : [[name, process.env[name]]],
    ),
  );
  const result = spawnSync(process.execPath, [script, command], {
    cwd,
    env: { ...base, GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output, ...extra },
    encoding: "utf8",
    timeout: 10_000,
  });
  return {
    status: result.status,
    output: result.stdout + result.stderr,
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
  const head = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", timeout: 10_000 }).stdout.trim();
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
  expect((await run("unknown", {})).output).toBe("Use offline, revision, verdict, select or nightly.\n");
});

async function fixtureRepository() {
  const repo = await mkdtemp(join(tmpdir(), "slides-select-"));
  onTestFinished(() => rm(repo, { recursive: true, force: true }));
  const config = ["-c", "user.name=T", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
  const git = (...args: string[]) => {
    const result = spawnSync("git", [...config, ...args], { cwd: repo, encoding: "utf8", timeout: 10_000 });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  };
  const write = async (path: string, content: string) => {
    await mkdir(join(repo, path, ".."), { recursive: true });
    await writeFile(join(repo, path), content);
  };
  git("init", "--quiet");
  return { repo, git, write };
}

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
  expect((await run("nightly", { ...env, EVENT_NAME: "schedule" })).status).not.toBe(0);
});
