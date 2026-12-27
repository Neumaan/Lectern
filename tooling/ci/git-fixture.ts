import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { initTestRepository } from "./test-repository.ts";

const identity = ["-c", "user.name=T", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];

// A throwaway git repository for one test, removed when that test finishes. Like
// initTestRepository, it clears the GIT_* variables that would select another repository.
export async function gitFixture(prefix: string) {
  const repo = await mkdtemp(join(tmpdir(), prefix));
  onTestFinished(() => rm(repo, { recursive: true, force: true }));
  const git = (...args: string[]) => {
    const result = spawnSync("git", [...identity, ...args], { cwd: repo, encoding: "utf8", timeout: 10_000 });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  };
  const write = async (path: string, content: string) => {
    await mkdir(join(repo, path, ".."), { recursive: true });
    await writeFile(join(repo, path), content);
  };
  initTestRepository(repo);
  return { repo, git, write };
}
