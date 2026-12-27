import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { initTestRepository } from "../ci/test-repository.ts";

const preCommit = new URL("../../.husky/pre-commit", import.meta.url);
const workflow = fileURLToPath(new URL("../../.github/workflows/complexity.yml", import.meta.url));

function run(command: string, args: string[], cwd?: string) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 15_000 });
  if (result.error) throw result.error;
  return { status: result.status, output: result.stdout + result.stderr };
}

function withFixture(check: (directory: string) => void) {
  const directory = mkdtempSync(join(tmpdir(), "slides-security-"));
  try {
    check(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function commitFixture(directory: string) {
  return run(
    "git",
    [
      "-c",
      "core.hooksPath=.githooks",
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.test",
      "commit",
      "-m",
      "test: exercise commit hook",
    ],
    directory,
  );
}

await test("pre-commit rejects a staged synthetic token even after it is removed from the working tree", () => {
  withFixture((directory) => {
    initTestRepository(directory);
    mkdirSync(join(directory, ".githooks"));
    writeFileSync(join(directory, ".githooks", "pre-commit"), `#!/bin/sh\n${readFileSync(preCommit, "utf8")}`, {
      mode: 0o755,
    });
    const secret = ["ghp", "_", "bJ9dQw0Lrs28MCzm6th2crFaqVvbEXUgoPN7"].join("");
    const file = "fixture.env";
    writeFileSync(join(directory, file), `TOKEN=${secret}\n`);
    assert.equal(run("git", ["add", file], directory).status, 0);
    writeFileSync(join(directory, file), "TOKEN=local\n");
    const result = commitFixture(directory);
    assert.equal(result.status, 1);
    assert.equal(result.output.includes(secret), false);
    assert.match(result.output, /github-pat/u);
    assert.match(result.output, /REDACTED/u);
    assert.equal(readFileSync(join(directory, file), "utf8"), "TOKEN=local\n");
  });
});

await test("actionlint and zizmor accept source CI and catch invalid or insecure workflows", () => {
  assert.deepEqual(run("actionlint", [workflow]), { status: 0, output: "" });
  const valid = run("zizmor", ["--offline", "--strict-collection", "--collect=workflows", "--", workflow]);
  assert.equal(valid.status, 0, valid.output);
  withFixture((directory) => {
    const fixture = join(directory, "fixture.yml");
    const source = `on: pull_request
permissions: { contents: read }
jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
`;
    writeFileSync(fixture, source);
    const insecure = run("zizmor", ["--offline", "--strict-collection", "--collect=workflows", "--", fixture]);
    assert.notEqual(insecure.status, 0);
    assert.match(insecure.output, /unpinned-uses/u);
    writeFileSync(fixture, source.replace("runs-on", "run-on"));
    const invalid = run("actionlint", [fixture]);
    assert.equal(invalid.status, 1);
    assert.match(invalid.output, /unexpected key "run-on"/u);
  });
});
