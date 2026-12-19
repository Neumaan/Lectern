import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inject, test } from "vitest";
import { fileURLToPath } from "node:url";
import { scriptFile } from "./complexity.ts";

const command = fileURLToPath(new URL("./complexity.ts", import.meta.url));
const fixtureDeadline = 45_000;

function checkSource(name: string, contents: string) {
  const root = mkdtempSync(join(tmpdir(), "slides-quality-"));
  try {
    const git = spawnSync("git", ["init", "--quiet"], { cwd: root });
    assert.equal(git.status, 0, git.stderr?.toString());
    writeFileSync(join(root, name), contents);
    const check = spawnSync(process.execPath, [command], {
      cwd: root,
      encoding: "utf8",
      timeout: 12_000,
      env: {
        ...process.env,
        __STRYKER_ACTIVE_MUTANT__: inject("activeMutant") ?? process.env["__STRYKER_ACTIVE_MUTANT__"],
      },
    });
    if (check.error) throw check.error;
    return { status: check.status, output: check.stdout + check.stderr };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function branches(count: number) {
  const conditions = Array.from({ length: count }, (_, i) => `if (x === ${i}) return ${i};`);
  return `function branches(x: number) {\n${conditions.join("\n")}\nreturn -1;\n}\n`;
}

function nested(depth: number, extra = "") {
  return `function nested(x: boolean) {\n${"if (x) {\n".repeat(depth)}return;\n${"}\n".repeat(depth)}${extra}}\n`;
}

function functionLines(count: number) {
  return `function size() {\n${"// Count this comment.\n\n".repeat(19)}${"\n".repeat(count - 40)}}\n`;
}

function astroFileLines(count: number) {
  return "<p>Slides</p>\n".repeat(count);
}

test(
  "checks code in Astro frontmatter and browser scripts",
  () => {
    assert.equal(scriptFile.test("page.astro"), true);
    assert.equal(scriptFile.test("page.md"), false);
    const code = nested(6);
    const frontmatter = checkSource("page.astro", `---\n${code}---\n<p>Slides</p>\n`);
    const script = checkSource("page.astro", `<p>Slides</p>\n<script>\n${code}</script>\n`);

    for (const result of [frontmatter, script]) {
      assert.equal(result.status, 1, result.output);
      assert.match(result.output, /A2 error/);
      assert.match(result.output, /A5 error/);
    }
  },
  fixtureDeadline,
);

test(
  "C4 rejects unreachable statements and constant branches",
  () => {
    const afterReturn = checkSource("dead.ts", "export function value() { return 1; throw new Error(); }\n");
    const afterThrow = checkSource("dead.ts", "export function value() { throw new Error(); return 1; }\n");
    const constantBranch = checkSource("dead.ts", "export function value() { if (false) return 1; return 2; }\n");

    for (const result of [afterReturn, afterThrow, constantBranch]) {
      assert.equal(result.status, 1, result.output);
      assert.match(result.output, /C4 error/);
    }
  },
  fixtureDeadline,
);

test(
  "C5 rejects debug output but allows an intentional browser print call",
  () => {
    for (const statement of ["console.log('debug')", "print('debug')", "debugger"]) {
      const result = checkSource("debug.ts", `${statement};\n`);
      assert.equal(result.status, 1, result.output);
      assert.match(result.output, /C5 error/);
    }
    const allowed = checkSource("print-page.ts", "export function printPage() { window.print(); }\n");
    assert.equal(allowed.status, 0, allowed.output);
  },
  fixtureDeadline,
);

test(
  "F8 rejects skipped and focused tests",
  () => {
    for (const method of ["skip", "only"]) {
      const source = `import { test } from "node:test";\ntest.${method}("disabled", () => {});\n`;
      const result = checkSource("focused.test.ts", source);
      assert.equal(result.status, 1, result.output);
      assert.match(result.output, /F8 error/);
    }
  },
  fixtureDeadline,
);

const cases = [
  { id: "A1", file: "branches.ts", allowed: branches(9), rejected: branches(10) },
  {
    id: "A2",
    file: "cognitive.ts",
    allowed: nested(5),
    rejected: nested(5, "if (x) return;\n"),
    otherViolation: true,
  },
  { id: "A3", file: "size.ts", allowed: functionLines(40), rejected: functionLines(41) },
  { id: "A4", file: "guest.astro", allowed: astroFileLines(300), rejected: astroFileLines(301) },
  { id: "A5", file: "depth.ts", allowed: nested(3), rejected: nested(4) },
  {
    id: "A6",
    file: "parameters.ts",
    allowed: "function run(a: number, b: number, c: number, d: number) {}\n",
    rejected: "function run(a: number, b: number, c: number, d: number, e: number) {}\n",
  },
];

for (const { id, file, allowed, rejected, otherViolation } of cases) {
  test(
    `${id} accepts its limit and blocks the next value`,
    () => {
      const atLimit = checkSource(file, allowed);
      assert.doesNotMatch(atLimit.output, new RegExp(`\\b${id}\\b`));
      assert.equal(atLimit.status, otherViolation ? 1 : 0, atLimit.output);

      const overLimit = checkSource(file, rejected);
      assert.equal(overLimit.status, 1, overLimit.output);
      assert.match(overLimit.output, new RegExp(`\\b${id}\\b`));
      assert.ok(overLimit.output.includes(file));
      if (id === "A6") assert.match(overLimit.output, /A6 warning/);
    },
    fixtureDeadline,
  );
}
