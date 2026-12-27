import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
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
