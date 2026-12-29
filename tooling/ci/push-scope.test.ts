import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { gitFixture } from "./git-fixture.ts";
import { docsOnly, gitDiff, pushedPaths, skipFullCheck } from "./push-scope.ts";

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

test("skipFullCheck skips only a push whose every change is docs Markdown", () => {
  expect(skipFullCheck(update("b", "a"), () => ["docs/a.md", "GLOSSARY.md"])).toBe(true);
  expect(skipFullCheck(update("b", "a"), () => ["docs/a.md", "apps/web/src/a.ts"])).toBe(false);
  expect(skipFullCheck(update("b", "a"), () => [])).toBe(false);
  expect(skipFullCheck(update("b", zero), () => ["docs/a.md"])).toBe(false);
  expect(skipFullCheck("", () => ["docs/a.md"])).toBe(false);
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
  const cwd = process.cwd();
  process.chdir(repo);
  try {
    expect(gitDiff(base, head)?.sort()).toEqual(["README.md", "docs/new name.md", "docs/old.md"]);
    expect(skipFullCheck(update(head, base))).toBe(true);
    expect(gitDiff(base, "f".repeat(base.length))).toBeUndefined();
  } finally {
    process.chdir(cwd);
  }
});

test("the CLI exits 0 for a docs-only push and 1 otherwise", async () => {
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
  const skipped = run(update(docs, base));
  expect(skipped.status).toBe(0);
  expect(skipped.stderr).toBe("Only Markdown docs changed, so the push skips the full check.\n");
  const checked = run(update(code, base));
  expect(checked.status).toBe(1);
  expect(checked.stderr).toBe("");
});
