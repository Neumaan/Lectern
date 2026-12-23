import { test } from "vitest";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const checkout = fileURLToPath(new URL("../../", import.meta.url));

function runTool(entry: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv) {
  const result = spawnSync(process.execPath, [join(checkout, entry), ...args], {
    cwd,
    encoding: "utf8",
    timeout: 30_000,
    env: env ? { ...process.env, ...env } : process.env,
  });
  if (result.error) throw result.error;
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function fixtureRoot(name: string, files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), `slides-${name}-`));
  for (const [file, contents] of Object.entries(files)) {
    const path = join(root, file);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, contents);
  }
  return root;
}

function checkKnip(root: string) {
  // Oxc raw transfer reserves a 6 GiB buffer and fails on constrained hosts; the
  // alternate parser mode runs the same knip checks (see phase-1-toolchain.md).
  return runTool("node_modules/knip/bin/knip.js", ["--directory", root, "--no-progress"], checkout, {
    KNIP_DISABLE_RAW_TRANSFER: "1",
  });
}

function checkJscpd(root: string) {
  return runTool(
    "node_modules/jscpd/run-jscpd.js",
    ["--threshold", "0", "--fail-on-empty", "--no-tips", "."],
    root,
  );
}

function checkSyncpack(root: string) {
  return runTool("node_modules/syncpack/index.cjs", ["lint"], root);
}

const duplicate = `export function total(values: number[]) {
  let sum = 0;
  for (const value of values) {
    if (value > 0) {
      sum += value;
    } else {
      sum -= value;
    }
  }
  return values.map((value) => String(value)).join(", ") + sum;
}
`;

test("knip rejects a dead file, dead export and unused dependency, then accepts the cleaned fixture", () => {
  const root = fixtureRoot("knip", {
    "package.json": JSON.stringify({
      name: "fixture",
      private: true,
      type: "module",
      main: "src/index.ts",
      dependencies: { zod: "4.6.7" },
    }),
    "src/index.ts": 'import { used } from "./lib.ts";\nexport const run = () => used;\n',
    "src/lib.ts": "export const used = 1;\nexport const unused = 2;\n",
    "src/orphan.ts": "export const orphan = 3;\n",
  });
  try {
    const rejected = checkKnip(root);
    assert.equal(rejected.status, 1, rejected.output);
    assert.match(rejected.output, /Unused files[\s\S]*src\/orphan\.ts/u);
    assert.match(rejected.output, /Unused dependencies[\s\S]*zod/u);
    assert.match(rejected.output, /Unused exports[\s\S]*unused[\s\S]*src\/lib\.ts/u);

    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({ name: "fixture", private: true, type: "module", main: "src/index.ts" }),
    );
    writeFileSync(join(root, "src/lib.ts"), "export const used = 1;\n");
    rmSync(join(root, "src/orphan.ts"));
    const accepted = checkKnip(root);
    assert.equal(accepted.status, 0, accepted.output);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 60_000);

test("jscpd rejects duplicated blocks with default settings and accepts distinct code", () => {
  const root = fixtureRoot("jscpd", { "first.ts": duplicate, "second.ts": duplicate });
  try {
    const rejected = checkJscpd(root);
    assert.equal(rejected.status, 1, rejected.output);
    assert.match(rejected.output, /Clone found/u);
    assert.match(rejected.output, /Found [1-9]\d* clones?\./u);

    writeFileSync(join(root, "second.ts"), "export const distinct = (value: string) => value.toUpperCase();\n");
    const accepted = checkJscpd(root);
    assert.equal(accepted.status, 0, accepted.output);
    assert.match(accepted.output, /Found 0 clones/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 60_000);

test("syncpack rejects mismatched versions and accepts aligned exact versions", () => {
  const root = fixtureRoot("syncpack", {
    ".syncpackrc.json": JSON.stringify({
      versionGroups: [
        {
          label: "Use workspace links for Slides packages",
          dependencies: ["$LOCAL"],
          dependencyTypes: ["prod", "dev", "peer"],
          pinVersion: "workspace:*",
        },
        {
          label: "Use exact versions for external dependencies",
          dependencyTypes: ["prod", "dev", "peer"],
          specifierTypes: ["!exact"],
          isBanned: true,
        },
      ],
    }),
    "package.json": JSON.stringify({ name: "root", version: "1.0.0", private: true, workspaces: ["packages/*"] }),
    "packages/a/package.json": JSON.stringify({ name: "a", version: "1.0.0", dependencies: { zod: "4.6.7" } }),
    "packages/b/package.json": JSON.stringify({ name: "b", version: "1.0.0", dependencies: { zod: "4.0.0" } }),
  });
  try {
    const rejected = checkSyncpack(root);
    assert.equal(rejected.status, 1, rejected.output);
    assert.match(rejected.output, /zod[\s\S]*4\.0\.0/u);

    const aligned = JSON.stringify({ name: "b", version: "1.0.0", dependencies: { zod: "4.6.7" } });
    writeFileSync(join(root, "packages/b/package.json"), aligned);
    const accepted = checkSyncpack(root);
    assert.equal(accepted.status, 0, accepted.output);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 60_000);
