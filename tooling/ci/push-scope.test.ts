import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, onTestFinished, test, vi } from "vitest";
import { gitFixture } from "./git-fixture.ts";
import { docsOnly, gitDiff, pushedPaths, pushScope, remoteBoundary } from "./push-scope.ts";

const zero = "0".repeat(64);
const update = (local: string, remote: string) => `refs/heads/stage ${local} refs/heads/stage ${remote}\n`;

test("docsOnly accepts Markdown under docs, .scratch and the root, and nothing else", () => {
  expect(docsOnly(["docs/a/b.md", ".scratch/phase-5/issues/01-x.md", "AGENTS.md"])).toBe(true);
  expect(docsOnly([])).toBe(false);
  for (const path of ["apps/site/src/content/docs/index.md", "packages/db/README.md", "docs/api/x.json", "a.ts"]) {
    expect(docsOnly(["docs/a.md", path]), path).toBe(false);
  }
  expect(docsOnly(["docsx/a.md"])).toBe(false);
  expect(docsOnly(["docs/a.mdx"])).toBe(false);
});

test("pushedPaths collects every update's files and skips deletions and blank lines", () => {
  const calls: string[] = [];
  const diff = (from: string, to: string) => {
    calls.push(`${from}..${to}`);
    return [`${to}.md`];
  };
  const input = `\n${update("b", "a")}  \r\n${update("d", "c")}${update(zero, "e")}`;
  expect(pushedPaths(input, diff)).toEqual(["b.md", "d.md"]);
  expect(calls).toEqual(["a..b", "c..d"]);
  expect(pushedPaths("", diff)).toEqual([]);
});

test("pushedPaths gives up on a new branch, a failed diff or a malformed line", () => {
  const diff = () => ["docs/a.md"];
  expect(pushedPaths(update("b", zero), diff)).toBeUndefined();
  expect(pushedPaths(update("b", "a"), () => undefined)).toBeUndefined();
  expect(pushedPaths("refs/heads/stage b refs/heads/stage\n", diff)).toBeUndefined();
  expect(pushedPaths("a b c d e\n", diff)).toBeUndefined();
});

test("pushScope checks nothing for docs, the new work on a branch, and everything on stage", () => {
  const docs = () => ["docs/a.md", "GLOSSARY.md"];
  const code = () => ["docs/a.md", "apps/web/src/a.ts"];
  const base = () => ["base"];
  const branch = (local: string, remote: string) => update(local, remote).replaceAll("stage", "feat/x");
  expect(pushScope(update("b", "a"), docs, base)).toBe("docs");
  expect(pushScope(update("b", "a"), code, base)).toBe("full");
  expect(pushScope(branch("b", "a"), code, base)).toBe("base");
  expect(pushScope(branch("b", zero), docs, base)).toBe("base");
  expect(pushScope(branch("b", "a") + update("d", "c"), code, base)).toBe("full");
});

test("pushScope compares a merge with its closest starting point and checks everything when it has none", () => {
  const branch = `refs/heads/x b refs/heads/x ${zero}\n`;
  const seen: string[][] = [];
  const none = (commits: string[]) => {
    seen.push(commits);
    return [];
  };
  expect(pushScope(`${branch}refs/heads/y c refs/heads/y ${zero}\n`, undefined, none)).toBe("full");
  expect(seen).toEqual([["b", "c"]]);
  const sizes: Record<string, string[]> = { old: ["a.ts", "b.ts", "c.ts"], stage: ["a.ts"] };
  const diff = (from: string) => sizes[from];
  expect(pushScope(branch, diff, () => ["gone", "old", "stage"])).toBe("stage");
  expect(
    pushScope(
      "",
      () => [],
      () => ["base"],
    ),
  ).toBe("full");
  expect(
    pushScope(
      `(delete) ${zero} refs/heads/x a\n`,
      () => [],
      () => ["base"],
    ),
  ).toBe("full");
});

test("remoteBoundary finds the pushed commit that a stack of new branches starts from", async () => {
  const { repo, git, write } = await gitFixture("slides-push-boundary-");
  const commit = async (name: string) => {
    await write(`${name}.ts`, "export {};\n");
    git("add", ".");
    git("commit", "-qm", name);
    return git("rev-parse", "HEAD");
  };
  const pushed = await commit("pushed");
  git("update-ref", "refs/remotes/origin/feat", pushed);
  const first = await commit("first");
  const second = await commit("second");
  expect(remoteBoundary([first, second], repo)).toEqual([pushed]);
  expect(remoteBoundary([pushed], repo)).toEqual([]);
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  onTestFinished(() => stderr.mockRestore());
  expect(remoteBoundary(["f".repeat(pushed.length)], repo)).toEqual([]);
  expect(stderr.mock.calls).toEqual([
    [expect.stringMatching(/^Git cannot compare the push\. fatal: bad object f+/u)],
  ]);
  git("checkout", "-q", "--detach", first);
  expect(remoteBoundary([first], repo)).toEqual([pushed]);
  expect(remoteBoundary([first, second], repo)).toEqual([]);
});

test("gitDiff lists both sides of a rename and returns undefined for an unknown commit", async () => {
  const { repo, git, write } = await gitFixture("slides-push-scope-");
  await write("docs/old.md", "a\n");
  await write("apps/a.ts", "export {};\n");
  git("add", ".");
  git("commit", "-qm", "base");
  const base = git("rev-parse", "HEAD");
  git("mv", "docs/old.md", "docs/new name.md");
  await write("README.md", "b\n");
  git("add", ".");
  git("commit", "-qm", "docs");
  const head = git("rev-parse", "HEAD");
  expect(gitDiff(base, head, repo)?.sort()).toEqual(["README.md", "docs/new name.md", "docs/old.md"]);
  expect(gitDiff(base, "f".repeat(base.length), repo)).toBeUndefined();
});

test("the CLI prints docs for a docs-only push and full for code on stage", async () => {
  const { repo, git, write } = await gitFixture("slides-push-scope-cli-");
  await write("docs/a.md", "a\n");
  git("add", ".");
  git("commit", "-qm", "base");
  const base = git("rev-parse", "HEAD");
  await write("docs/a.md", "b\n");
  git("commit", "-qam", "docs");
  const docs = git("rev-parse", "HEAD");
  await write("a.ts", "export {};\n");
  git("add", ".");
  git("commit", "-qm", "code");
  const code = git("rev-parse", "HEAD");
  const script = fileURLToPath(new URL("push-scope.ts", import.meta.url));
  const run = (input: string) =>
    spawnSync(process.execPath, [script], { cwd: repo, input, encoding: "utf8", timeout: 30_000 });
  expect(run(update(docs, base))).toMatchObject({ status: 0, stdout: "docs\n", stderr: "" });
  expect(run(update(code, base))).toMatchObject({ status: 0, stdout: "full\n", stderr: "" });
});
