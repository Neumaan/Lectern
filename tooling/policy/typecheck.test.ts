import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const checkout = fileURLToPath(new URL("../../", import.meta.url));

function compile(project: string, source: string) {
  const extendsFrom = join(checkout, project);
  const root = mkdtempSync(join(dirname(extendsFrom), "node_modules/.slides-compiler-"));
  const config = join(root, "tsconfig.json");
  try {
    writeFileSync(join(root, "fixture.ts"), source);
    writeFileSync(join(root, "package.json"), '{"type":"module"}');
    writeFileSync(config, JSON.stringify({ extends: extendsFrom, include: ["fixture.ts"] }));
    const result = spawnSync(process.execPath, [join(checkout, "node_modules/typescript/bin/tsc"), "-p", config], {
      cwd: checkout,
      encoding: "utf8",
    });
    if (result.error) throw result.error;
    return result;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("Node checks reject unsafe indexing, inexact optionals, implicit any and DOM globals", () => {
  const result = compile(
    "tsconfig.json",
    [
      "export const first: string = ([] as string[])[0];",
      "export const options: { port?: number } = { port: undefined };",
      "export const identity = (value) => value;",
      "export const title = document.title;",
    ].join("\n"),
  );
  assert.equal(result.status, 2, result.stdout);
  for (const code of ["TS2322", "TS2375", "TS7006", "TS2584"]) assert.match(result.stdout, new RegExp(code, "u"));
}, 15_000);

test("the workspace compiler accepts DOM code and rejects Node globals", () => {
  const result = compile("apps/web/tsconfig.json", "export const title = document.title;\nprocess.cwd();");
  assert.equal(result.status, 2, result.stdout);
  assert.match(result.stdout, /fixture\.ts\(2,1\): error TS2591/u);
  assert.doesNotMatch(result.stdout, /TS5083|fixture\.ts\(1,/u);
}, 15_000);
