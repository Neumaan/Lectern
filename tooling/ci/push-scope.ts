import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Markdown outside the app and package source. The commit hook has already checked the tickets among
// these files, so a push that changes only them checks nothing. Site pages under apps/ are product content.
const docsFile = /^(?:(?:docs|\.scratch)\/.+|[^/]+)\.md$/u;
const absent = /^0+$/u;
// CI runs on pull requests only, so a direct push here has no other full check.
const sharedBranch = /^refs\/heads\/(?:stage|main)$/u;

type Diff = (from: string, to: string) => string[] | undefined;
type Boundary = (commits: string[]) => string[];

export function docsOnly(paths: readonly string[]) {
  return paths.length > 0 && paths.every((path) => docsFile.test(path));
}

const git = (args: string[], cwd: string) => spawnSync("git", args, { cwd, encoding: "utf8", timeout: 30_000 });

export function gitDiff(from: string, to: string, cwd = process.cwd()) {
  const result = git(["diff", "--name-only", "--no-renames", "-z", from, to], cwd);
  return result.status === 0 ? result.stdout.split("\0").filter((path) => path !== "") : undefined;
}

/**
 * The commits already on the remote that the pushed work starts from. None when the checkout lacks some of
 * that work, because the checks read the checkout.
 */
export function remoteBoundary(commits: string[], cwd = process.cwd()) {
  const missing = git(["rev-list", "--max-count=1", ...commits, "--not", "HEAD"], cwd);
  const result = git(["rev-list", "--boundary", ...commits, "--not", "--remotes=origin"], cwd);
  if (missing.status !== 0 || result.status !== 0) {
    process.stderr.write(`Checking everything: git cannot compare the push. ${missing.stderr || result.stderr}`);
    return [];
  }
  if (missing.stdout !== "") return [];
  const lines = result.stdout.split(/\r?\n/u);
  return lines.filter((line) => line.startsWith("-")).map((line) => line.slice(1));
}

// The files each ref update changes on the remote, read from the pre-push hook's input lines
// `<local ref> <local id> <remote ref> <remote id>`. Undefined when a line cannot be compared: a
// new remote branch, an object missing locally or a malformed line.
export function pushedPaths(updates: string, diff: Diff) {
  const paths: string[] = [];
  for (const line of updates.split(/\r?\n/u)) {
    const fields = line.trim().split(/\s+/u);
    if (fields.join("") === "") continue;
    const [, local, , remote] = fields;
    if (fields.length !== 4 || local === undefined || remote === undefined) return undefined;
    if (absent.test(local)) continue;
    if (absent.test(remote)) return undefined;
    const changed = diff(remote, local);
    if (changed === undefined) return undefined;
    paths.push(...changed);
  }
  return paths;
}

/** What the push must check: "docs" for nothing, "full" for everything, or the commit to compare with. */
export function pushScope(updates: string, diff: Diff = gitDiff, boundary: Boundary = remoteBoundary) {
  const paths = pushedPaths(updates, diff);
  if (paths !== undefined && docsOnly(paths)) return "docs";
  const refs = updates.split(/\r?\n/u).map((line) => line.trim().split(/\s+/u));
  const commits = refs.flatMap(([, local]) => (local === undefined || absent.test(local) ? [] : [local]));
  if (commits.length === 0 || refs.some(([, , remote]) => sharedBranch.test(remote ?? ""))) return "full";
  // A merge has several starting points. Each is already checked, so take the one with the least to check.
  const size = (base: string) => diff(base, "HEAD")?.length ?? Number.POSITIVE_INFINITY;
  const [closest] = boundary(commits)
    .map((base) => ({ base, changed: size(base) }))
    .sort((a, b) => a.changed - b.changed);
  return closest?.base ?? "full";
}

if (import.meta.main) process.stdout.write(`${pushScope(readFileSync(0).toString())}\n`);
