import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const checkout = fileURLToPath(new URL("./", import.meta.url));

function cruise(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "slides-boundaries-"));
  try {
    for (const [name, source] of Object.entries(files)) {
      const path = join(root, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, source);
    }
    const args = [
      join(checkout, "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs"),
      "--config",
      join(checkout, ".dependency-cruiser.cjs"),
      "--output-type",
      "err",
      ".",
    ];
    const result = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", timeout: 30_000 });
    if (result.error) throw result.error;
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const publicPackage = {
  "packages/one/index.ts": 'export { value } from "./lib/value.ts"; export type Value = number;',
  "packages/one/lib/value.ts": "export const value = 42; export type Private = number;",
  "packages/one/tests/fixture.ts": "export const expected = 42;",
};

test("public imports, private implementation and own test fixtures produce a nonempty TypeScript graph", () => {
  const result = cruise({
    ...publicPackage,
    "packages/one/tests/index.test.ts": 'import "../index.ts"; import "./fixture.ts";',
  });
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /4 modules, 3 dependencies cruised/u);
}, 40_000);

test("reports forbidden imports across the TypeScript dependency graph", () => {
  const result = cruise({
    ...publicPackage,
    "apps/api/src/main.ts": 'import "./missing.ts";',
    "apps/web/src/view.tsx": 'import type { Private } from "../../../packages/one/lib/value.ts";',
    "apps/web/src/logger.ts": 'import "../../../packages/logger/index.ts";',
    "apps/web/src/api.ts": 'import "../../api/src/main.ts";',
    "apps/site/src/edge/view.ts": 'import "../bridge.ts";',
    "apps/site/src/bridge.ts": 'import "node:fs";',
    "packages/logger/index.ts": "export {};",
    "packages/one/lib/value.ts": `${publicPackage["packages/one/lib/value.ts"]} import "../index.ts";`,
    "packages/one/leak.ts": 'export { expected } from "./tests/fixture.ts";',
    "packages/one/tests/index.test.ts": 'await import("../lib/value.ts");',
    "packages/two/index.mts": 'export type { Private } from "../one/lib/value.ts";',
    "packages/two/server.ts": 'import "../../apps/api/src/main.ts";',
  });
  assert.equal(result.status, 11, result.output);
  assert.match(result.output, /error private-package-entry: apps\/web\/src\/view\.tsx/u);
  assert.match(result.output, /error private-package-entry-across-packages: packages\/two\/index\.mts/u);
  assert.match(result.output, /error tests-through-entrypoints: packages\/one\/tests\/index\.test\.ts/u);
  assert.match(result.output, /error production-to-test: packages\/one\/leak\.ts/u);
  assert.match(result.output, /error app-to-app: apps\/web\/src\/api\.ts/u);
  assert.match(result.output, /error package-to-app: packages\/two\/server\.ts/u);
  assert.match(result.output, /error browser-to-node: apps\/web\/src\/logger\.ts/u);
  assert.match(result.output, /error workspace-package-name: apps\/web\/src\/logger\.ts/u);
  assert.match(result.output, /error browser-to-node: apps\/site\/src\/edge\/view\.ts/u);
  assert.match(result.output, /error unresolved: apps\/api\/src\/main\.ts/u);
  assert.match(result.output, /error circular: packages\/one\/index\.ts/u);
}, 40_000);

test("reports api-to-browser, workspace-package-name-across-packages, dev deps, and dodopayments", () => {
  const result = cruise({
    ...publicPackage,
    "apps/api/package.json": JSON.stringify({ devDependencies: { "fake-dev": "1.0.0" } }),
    "apps/api/node_modules/fake-dev/package.json": JSON.stringify({ name: "fake-dev", main: "index.js" }),
    "apps/api/node_modules/fake-dev/index.js": "module.exports = {};",
    "apps/api/src/dev-use.ts": 'import "fake-dev";',
    "apps/api/src/ui.ts": 'import "../../../packages/ui/index.ts";',
    "apps/web/src/billing.ts": 'import "dodopayments";',
    "node_modules/dodopayments/package.json": JSON.stringify({ name: "dodopayments", main: "index.js" }),
    "node_modules/dodopayments/index.js": "module.exports = {};",
    "packages/ui/index.ts": "export {};",
    "packages/two/reexport.ts": 'export { value } from "../one/index.ts";',
  });
  assert.equal(result.status, 5, result.output);
  assert.match(result.output, /error api-to-browser: apps\/api\/src\/ui\.ts/u);
  assert.match(result.output, /error workspace-package-name: apps\/api\/src\/ui\.ts/u);
  assert.match(result.output, /error production-to-dev-dependency: apps\/api\/src\/dev-use\.ts/u);
  assert.match(result.output, /error workspace-package-name-across-packages: packages\/two\/reexport\.ts/u);
  assert.match(result.output, /error browser-to-node: apps\/web\/src\/billing\.ts/u);
}, 40_000);

test("allows astro:content only in site content config and reports other unresolved imports there", () => {
  const allowed = cruise({
    "apps/site/src/content.config.ts": 'import "astro:content";',
  });
  assert.equal(allowed.status, 0, allowed.output);

  const rejected = cruise({
    "apps/site/src/content.config.ts": 'import "./missing-collection.ts";',
    "apps/site/src/other.ts": 'import "astro:content";',
  });
  assert.equal(rejected.status, 2, rejected.output);
  assert.match(rejected.output, /error unresolved-site-content: apps\/site\/src\/content\.config\.ts/u);
  assert.match(rejected.output, /error unresolved: apps\/site\/src\/other\.ts/u);
}, 40_000);
