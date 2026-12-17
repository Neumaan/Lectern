import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const checkout = fileURLToPath(new URL("../", import.meta.url));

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

test("the affected build follows shared source and compiler policy changes and rejects a missing base", () => {
  const root = mkdtempSync(join(tmpdir(), "slides-workspace-"));
  const build = { build: "node --version" };
  try {
    for (const file of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "turbo.json"]) {
      const source = join(checkout, file);
      if (existsSync(source)) cpSync(source, join(root, file));
    }
    addPackage(root, "apps/consumer", {
      name: "consumer",
      scripts: build,
      dependencies: { shared: "workspace:*" },
    });
    addPackage(root, "apps/independent", { name: "independent", scripts: build });
    addPackage(root, "packages/shared", { name: "shared", exports: "./index.ts" });
    const shared = join(root, "packages/shared/index.ts");
    writeFileSync(shared, "export const label = 'Before';\n");
    git(root, "init", "--quiet");
    git(root, "add", ".");
    git(root, "commit", "-qm", "Create workspace");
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
