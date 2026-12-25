import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";

const script = fileURLToPath(new URL("./pr-checks.ts", import.meta.url));
const folders: string[] = [];

afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

async function run(command: string, extra: Record<string, string>) {
  const folder = await mkdtemp(join(tmpdir(), "slides-pr-checks-"));
  folders.push(folder);
  const summary = join(folder, "summary.md");
  const base = Object.fromEntries(
    ["PATH", "Path", "SystemRoot"].flatMap((name) =>
      process.env[name] === undefined ? [] : [[name, process.env[name]]],
    ),
  );
  const result = spawnSync(process.execPath, [script, command], {
    env: { ...base, GITHUB_STEP_SUMMARY: summary, ...extra },
    encoding: "utf8",
    timeout: 10_000,
  });
  return {
    status: result.status,
    output: result.stdout + result.stderr,
    summary: existsSync(summary) ? await readFile(summary, "utf8") : "",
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
  });
  const needs = JSON.stringify({ browser: { result: "failure" } });
  const verdict = await run("verdict", { HEAD_SHA: head, NEEDS_JSON: needs });
  expect(verdict.status).toBe(1);
  expect(verdict.summary).toBe(`Required checks failed for ${head}.\n- browser: failure\n`);
  expect((await run("unknown", {})).output).toBe("Use offline, revision or verdict.\n");
});
