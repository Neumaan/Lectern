import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { initTestRepository, repositoryEnvVars } from "./test-repository.ts";

async function folder() {
  const directory = await mkdtemp(join(tmpdir(), "slides-test-repository-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test("the cleared variables include every repository variable that git itself lists", () => {
  const local = spawnSync("git", ["rev-parse", "--local-env-vars"], { encoding: "utf8", timeout: 10_000 });
  expect(local.status, local.stderr).toBe(0);
  expect(local.stdout.trim().split("\n")).toContain("GIT_DIR");
  expect(repositoryEnvVars).toEqual(expect.arrayContaining(local.stdout.trim().split("\n")));
  expect(repositoryEnvVars).toEqual(
    expect.arrayContaining(["GIT_CEILING_DIRECTORIES", "GIT_DISCOVERY_ACROSS_FILESYSTEM", "GIT_NAMESPACE"]),
  );
});

test("a test repository is created in its folder and the repository variables leave the process", async () => {
  const elsewhere = await folder();
  const directory = await folder();
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  for (const name of repositoryEnvVars) vi.stubEnv(name, join(elsewhere, name));
  initTestRepository(directory);
  expect(existsSync(join(directory, ".git", "HEAD"))).toBe(true);
  expect(existsSync(join(elsewhere, "GIT_DIR"))).toBe(false);
  expect(repositoryEnvVars.filter((name) => name in process.env)).toEqual([]);
});

test("a commit in a test repository starts no background maintenance", async () => {
  const directory = await folder();
  initTestRepository(directory);
  const commit = ["commit", "--quiet", "--allow-empty", "--message", "First"];
  const author = ["-c", "user.name=T", "-c", "user.email=t@example.invalid"];
  const { status, stderr } = spawnSync("git", [...author, ...commit], {
    cwd: directory,
    encoding: "utf8",
    env: { ...process.env, GIT_TRACE: "1" },
    timeout: 10_000,
  });
  expect(status, stderr).toBe(0);
  expect(stderr).toContain("git commit");
  expect(stderr).not.toContain("maintenance run");
});

test("a test repository that git cannot create fails with git's message", async () => {
  const directory = await folder();
  await writeFile(join(directory, ".git"), "not a gitfile\n");
  expect(() => initTestRepository(directory)).toThrow(/^git init failed: fatal: invalid gitfile format/u);
  expect(() => initTestRepository(join(directory, "missing"))).toThrow(/ENOENT/u);
});
