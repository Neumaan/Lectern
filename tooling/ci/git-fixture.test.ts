import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { touchedPaths } from "./check-changed.ts";
import { gitFixture } from "./git-fixture.ts";

// Each test spawns git several times, which can pass the 5 s default on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

test("the git fixture writes nested files into a fresh repository and commits them", async () => {
  const { repo, git, write } = await gitFixture("slides-git-fixture-");
  expect(git("rev-parse", "--show-toplevel").toLowerCase()).toBe(repo.replaceAll("\\", "/").toLowerCase());
  await write("apps/api/src/store.ts", "one\n");
  expect(await readFile(join(repo, "apps/api/src/store.ts"), "utf8")).toBe("one\n");
  git("add", ".");
  git("commit", "-qm", "First");
  expect(git("log", "--format=%an <%ae> %s")).toBe("T <t@example.invalid> First");
  expect(existsSync(join(repo, ".git"))).toBe(true);
});

test("a failing git command in the fixture fails the test with git's message", async () => {
  const { git } = await gitFixture("slides-git-fixture-");
  expect(() => git("rev-parse", "missing-ref")).toThrow(/missing-ref/u);
});

async function snapshot(directory: string) {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
  const read = async (file: string): Promise<[string, Buffer]> => [
    relative(directory, file),
    await readFile(file),
  ];
  return new Map(await Promise.all(files.map(read)));
}

test("the GIT_* variables a git hook exports cannot send the fixture's git commands to another repository", async () => {
  const victim = await gitFixture("slides-git-victim-");
  await victim.write("kept.ts", "1;\n");
  victim.git("add", ".");
  victim.git("commit", "-qm", "Victim");
  const before = await snapshot(join(victim.repo, ".git"));
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
  vi.stubEnv("GIT_DIR", join(victim.repo, ".git"));
  vi.stubEnv("GIT_WORK_TREE", victim.repo);
  vi.stubEnv("GIT_INDEX_FILE", join(victim.repo, ".git", "index"));
  const { repo, git, write } = await gitFixture("slides-git-fixture-");
  expect(git("rev-parse", "--show-toplevel").toLowerCase()).toBe(repo.replaceAll("\\", "/").toLowerCase());
  await write("base.ts", "1;\n");
  git("add", ".");
  git("commit", "-qm", "Base");
  const base = git("rev-parse", "HEAD");
  await write("head.ts", "1;\n");
  expect(touchedPaths(base, repo)).toEqual(["head.ts"]);
  expect(await snapshot(join(victim.repo, ".git"))).toEqual(before);
});
