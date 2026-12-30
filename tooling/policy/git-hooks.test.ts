import { spawnSync } from "node:child_process";
import { chmod, readFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { gitFixture } from "../ci/git-fixture.ts";

const hooks = fileURLToPath(new URL("../../.husky/", import.meta.url)).replaceAll("\\", "/");
// Records each call. The fake node answers for push-scope.ts, and FAIL names the call that fails.
const fakeTool = `#!/bin/sh
call="$(basename "$0") $*"
echo "$call" >> "$CALLS"
case "$call" in *push-scope.ts) echo "$SCOPE" ;; esac
[ "$call" != "$FAIL" ]
`;

async function hookFixture() {
  const { repo, git, write } = await gitFixture("slides-hooks-");
  for (const tool of ["gitleaks", "lint-staged", "node", "osv-scanner", "pnpm"]) {
    await write(`.git/bin/${tool}`, fakeTool);
    await chmod(join(repo, ".git/bin", tool), 0o755);
  }
  // Git starts the shell, because Windows has no sh of its own on the PATH.
  const run = async (hook: string, env: { SCOPE?: string; FAIL?: string } = {}) => {
    await write(".git/calls", "");
    const { status } = spawnSync(
      "git",
      ["-c", `alias.hook-under-test=!sh -e "${hooks}${hook}"`, "hook-under-test"],
      {
        cwd: repo,
        input: "refs/heads/x b refs/heads/x a\n",
        env: {
          ...process.env,
          SCOPE: "",
          FAIL: "",
          ...env,
          CALLS: join(repo, ".git/calls").replaceAll("\\", "/"),
          PATH: `${join(repo, ".git/bin")}${delimiter}${process.env["PATH"] ?? ""}`,
        },
        timeout: 20_000,
      },
    );
    const calls = (await readFile(join(repo, ".git/calls"), "utf8")).trim().split("\n");
    return { status, calls };
  };
  return { git, write, run };
}

const pushPolicy = ["node tooling/security/push-policy.ts", "node tooling/ci/push-scope.ts"] as const;

test("pre-push runs no checks for docs, everything for a full push and the affected tests otherwise", async () => {
  const { run } = await hookFixture();
  expect(await run("pre-push", { SCOPE: "docs" })).toEqual({ status: 0, calls: pushPolicy });
  expect(await run("pre-push", { SCOPE: "full" })).toEqual({
    status: 0,
    calls: [...pushPolicy, "pnpm check", "pnpm knip", "pnpm dup"],
  });
  expect(await run("pre-push", { SCOPE: "abc123" })).toEqual({
    status: 0,
    calls: [
      ...pushPolicy,
      "pnpm check:changed abc123",
      "pnpm typecheck",
      "pnpm deps:check",
      "pnpm knip",
      "pnpm dup",
    ],
  });
}, 30_000);

test("pre-push stops when any check fails", async () => {
  const { run } = await hookFixture();
  for (const [SCOPE, FAIL] of [
    ["docs", pushPolicy[0]],
    ["docs", pushPolicy[1]],
    ["full", "pnpm check"],
    ["abc123", "pnpm check:changed abc123"],
    ["abc123", "pnpm typecheck"],
    ["abc123", "pnpm deps:check"],
    ["abc123", "pnpm knip"],
    ["abc123", "pnpm dup"],
  ] as const) {
    const { status, calls } = await run("pre-push", { SCOPE, FAIL });
    expect(status, FAIL).toBe(1);
    expect(calls.at(-1)).toBe(FAIL);
  }
}, 30_000);

test("pre-commit scans for advisories only when the lockfile is staged", async () => {
  const { git, write, run } = await hookFixture();
  await write("pnpm-lock.yaml", "lockfileVersion: 9\n");
  await write("a.ts", "export {};\n");
  git("add", "a.ts");
  const checks = [
    "gitleaks git --staged --redact=100 --verbose --timeout=120 .",
    "lint-staged --hide-unstaged --relative",
    "lint-staged --hide-all --diff-filter=ACMRD --config tooling/policy/lint-staged.json",
  ];
  expect(await run("pre-commit")).toEqual({ status: 0, calls: checks });
  for (const [index, FAIL] of checks.entries()) {
    expect(await run("pre-commit", { FAIL })).toEqual({ status: 1, calls: checks.slice(0, index + 1) });
  }
  git("add", "pnpm-lock.yaml");
  const { status, calls } = await run("pre-commit");
  expect(status).toBe(0);
  expect(calls.slice(0, 3)).toEqual(checks);
  expect(calls[3]).toMatch(/^osv-scanner scan source --lockfile .*pnpm-lock\.yaml$/u);
}, 30_000);
