import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Markdown outside the app and package source. No check reads these files, so a push that changes
// only them skips the full check. Site pages under apps/ are product content and still get it.
const docsFile = /^(?:(?:docs|\.scratch)\/.+|[^/]+)\.md$/u;
const absent = /^0+$/u;

type Diff = (from: string, to: string) => string[] | undefined;

export function docsOnly(paths: readonly string[]) {
  return paths.length > 0 && paths.every((path) => docsFile.test(path));
}

export function gitDiff(from: string, to: string) {
  const result = spawnSync("git", ["diff", "--name-only", "--no-renames", "-z", from, to], {
    encoding: "utf8",
    timeout: 30_000,
  });
  return result.status === 0 ? result.stdout.split("\0").filter((path) => path !== "") : undefined;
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

export function skipFullCheck(updates: string, diff: Diff = gitDiff) {
  const paths = pushedPaths(updates, diff);
  return paths !== undefined && docsOnly(paths);
}

if (import.meta.main) {
  const skip = skipFullCheck(readFileSync(0).toString());
  if (skip) process.stderr.write("Only Markdown docs changed, so the push skips the full check.\n");
  process.exitCode = skip ? 0 : 1;
}
