import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { initTestRepository } from "../ci/test-repository.ts";

const checkout = fileURLToPath(new URL("../../", import.meta.url));

function git(root: string, ...args: string[]) {
  const config = [
    "-c",
    "user.name=Slides Test",
    "-c",
    "user.email=slides@example.invalid",
    "-c",
    "core.hooksPath=.git/hooks",
    "-c",
    "commit.gpgsign=false",
  ];
  const result = spawnSync("git", [...config, ...args], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

function addPackage(root: string, directory: string, manifest: object) {
  const location = join(root, directory);
  mkdirSync(location, { recursive: true });
  writeFileSync(join(location, "package.json"), JSON.stringify({ private: true, ...manifest }));
}

function affectedBuild(root: string, base: string) {
  return spawnSync("pnpm run build --affected --dry", {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN: "false",
      TURBO_SCM_BASE: base,
      TURBO_SCM_HEAD: "HEAD",
    },
    shell: true,
  });
}

function createWorkspace(root: string) {
  for (const file of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "turbo.json"]) {
    cpSync(join(checkout, file), join(root, file));
  }
  const scripts = { build: "node --version" };
  addPackage(root, "apps/consumer", { name: "consumer", scripts, dependencies: { shared: "workspace:*" } });
  addPackage(root, "apps/independent", { name: "independent", scripts });
  addPackage(root, "packages/shared", { name: "shared", exports: "./index.ts" });
  const source = join(root, "packages/shared/index.ts");
  writeFileSync(source, "export const label = 'Before';\n");
  initTestRepository(root);
  git(root, "add", ".");
  git(root, "commit", "-qm", "Create workspace");
  return source;
}

test("the affected build follows shared source and compiler policy changes and rejects a missing base", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-workspace-"));
  try {
    const shared = createWorkspace(root);
    writeFileSync(shared, "export const label = 'After';\n");
    git(root, "commit", "-qam", "Edit buildless package");

    const affected = affectedBuild(root, "HEAD~1");
    assert.equal(affected.status, 0, affected.error?.message ?? affected.stderr);
    assert.match(affected.stdout, /consumer#build/u);
    assert.doesNotMatch(affected.stdout, /independent#build/u);

    writeFileSync(join(root, "tsconfig.json"), '{"compilerOptions":{"strict":true}}\n');
    git(root, "add", "tsconfig.json");
    git(root, "commit", "-qm", "Change root compiler policy");
    const policy = affectedBuild(root, "HEAD~1");
    assert.equal(policy.status, 0, policy.error?.message ?? policy.stderr);
    assert.match(policy.stdout, /consumer#build/u);
    assert.match(policy.stdout, /independent#build/u);

    const withoutBase = affectedBuild(root, "missing-workspace-test-base");
    assert.equal(withoutBase.status, 1, withoutBase.stderr);
    assert.match(withoutBase.stderr, /Unable to query SCM/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

test("the affected build invalidates all apps when pnpm-workspace.yaml changes", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-workspace-yaml-"));
  try {
    createWorkspace(root);
    appendFileSync(join(root, "pnpm-workspace.yaml"), "\n# workspace policy change\n");
    git(root, "add", "pnpm-workspace.yaml");
    git(root, "commit", "-qm", "Change pnpm workspace config");

    const workspace = affectedBuild(root, "HEAD~1");
    assert.equal(workspace.status, 0, workspace.error?.message ?? workspace.stderr);
    assert.match(workspace.stdout, /consumer#build/u);
    assert.match(workspace.stdout, /independent#build/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

test("syncpack enforces exact versions in pnpm-workspace.yaml overrides", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-syncpack-overrides-"));
  const syncpack = join(checkout, "node_modules/syncpack/index.cjs");
  const config = join(checkout, ".syncpackrc.json");
  try {
    addPackage(root, ".", { name: "root", version: "0.0.0" });
    writeFileSync(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "apps/*"\noverrides:\n  foo: "^1.2.3"\n');
    const rejected = spawnSync(process.execPath, [syncpack, "lint", "--config", config, "--no-ansi"], {
      cwd: root,
      encoding: "utf8",
      timeout: 30_000,
    });
    assert.equal(rejected.status, 1, `${rejected.stdout}${rejected.stderr}`);
    assert.match(`${rejected.stdout}${rejected.stderr}`, /IsBanned/u);

    writeFileSync(join(root, "pnpm-workspace.yaml"), 'packages:\n  - "apps/*"\noverrides:\n  foo: "1.2.3"\n');
    const accepted = spawnSync(process.execPath, [syncpack, "lint", "--config", config, "--no-ansi"], {
      cwd: root,
      encoding: "utf8",
      timeout: 30_000,
    });
    assert.equal(accepted.status, 0, `${accepted.stdout}${accepted.stderr}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);
