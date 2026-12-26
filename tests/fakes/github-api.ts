import type { ServerResponse } from "node:http";
import { createLocalHttpServerHarness } from "./local-http-server.ts";

// Response shapes follow the GitHub REST documentation for GET /repos/{owner}/{repo}/commits/{ref},
// GET /repos/{owner}/{repo}/commits/{ref}/check-runs and GET /repos/{owner}/{repo}/compare/{basehead}.
// Only the fields the release tooling reads are served.
export type FakeCheckRun = {
  name: string;
  status: "queued" | "in_progress" | "completed";
  conclusion: "success" | "failure" | "cancelled" | "skipped" | "timed_out" | null;
};

export type GitHubApiFakeState = {
  repository: string;
  token: string;
  /** Commits on the branch's first-parent history, oldest first. */
  branch: { name: string; commits: readonly string[] };
  /**
   * Side-branch commits, oldest first, that a branch merge commit brings in as its second parent. The
   * side branch starts from the merge commit's first parent.
   */
  merged?: Readonly<Record<string, readonly string[]>>;
  /** Commits that exist but are not on the branch. */
  elsewhere?: readonly string[];
  /** Check runs per commit, oldest first. Reruns repeat a name. */
  checkRuns: Readonly<Record<string, readonly FakeCheckRun[]>>;
};

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function resolve(state: GitHubApiFakeState, ref: string) {
  return ref === state.branch.name ? state.branch.commits.at(-1) : ref;
}

function sideParents(state: GitHubApiFakeState, commit: string): string[] | undefined {
  for (const [mergeCommit, side] of Object.entries(state.merged ?? {})) {
    const position = side.indexOf(commit);
    if (position > 0) return [side[position - 1] ?? ""];
    if (position === 0) return parentsOf(state, mergeCommit)?.slice(0, 1) ?? [];
  }
  return undefined;
}

/** The commit's parents, first parent first, or `undefined` for an unknown commit. */
function parentsOf(state: GitHubApiFakeState, commit: string): string[] | undefined {
  const { commits } = state.branch;
  const index = commits.indexOf(commit);
  if (index < 0)
    return sideParents(state, commit) ?? (state.elsewhere?.includes(commit) === true ? [] : undefined);
  const first = commits.slice(Math.max(0, index - 1), index);
  const side = state.merged?.[commit]?.at(-1);
  return side === undefined ? first : [...first, side];
}

function ancestors(state: GitHubApiFakeState, commit: string): Set<string> | undefined {
  if (parentsOf(state, commit) === undefined) return undefined;
  const seen = new Set<string>();
  const pending = [commit];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (seen.has(next)) continue;
    seen.add(next);
    pending.push(...(parentsOf(state, next) ?? []));
  }
  return seen;
}

function compareBody(state: GitHubApiFakeState, base: string, head: string) {
  const [from, to] = [ancestors(state, resolve(state, base) ?? ""), ancestors(state, resolve(state, head) ?? "")];
  if (from === undefined || to === undefined) return undefined;
  const ahead_by = [...to].filter((commit) => !from.has(commit)).length;
  const behind_by = [...from].filter((commit) => !to.has(commit)).length;
  let status = "diverged";
  if (ahead_by === 0 && behind_by === 0) status = "identical";
  else if (ahead_by === 0) status = "behind";
  else if (behind_by === 0) status = "ahead";
  return { status, ahead_by, behind_by };
}

function checkRunsBody(state: GitHubApiFakeState, commit: string, query: URLSearchParams) {
  const runs = (state.checkRuns[commit] ?? [])
    .map((run, index) => ({ id: index + 1, head_sha: commit, ...run }))
    .filter((run) => run.name === query.get("check_name"));
  const listed = query.get("filter") === "latest" ? runs.slice(-1) : runs;
  return { total_count: listed.length, check_runs: [...listed].reverse() };
}

function commitBody(state: GitHubApiFakeState, ref: string) {
  const sha = resolve(state, ref) ?? "";
  const parents = parentsOf(state, sha);
  return parents === undefined ? undefined : { sha, parents: parents.map((parent) => ({ sha: parent })) };
}

function route(state: GitHubApiFakeState, url: URL): [number, unknown] {
  const prefix = `/repos/${state.repository}/`;
  const path = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : "";
  const checks = /^commits\/([0-9a-f]+)\/check-runs$/u.exec(path);
  if (checks !== null) return [200, checkRunsBody(state, checks[1] ?? "", url.searchParams)];
  const commit = /^commits\/([^/]+)$/u.exec(path);
  const compare = /^compare\/([^.]+)\.\.\.([^.]+)$/u.exec(path);
  let body: unknown;
  if (commit !== null) body = commitBody(state, commit[1] ?? "");
  else if (compare !== null) body = compareBody(state, compare[1] ?? "", compare[2] ?? "");
  return body === undefined ? [404, { message: "Not Found" }] : [200, body];
}

export function createGitHubApiFake(state: GitHubApiFakeState) {
  const server = createLocalHttpServerHarness();
  const paths: string[] = [];
  return {
    paths,
    start: () =>
      server.start((req, res) => {
        const url = new URL(req.url ?? "/", "http://github.test");
        paths.push(url.pathname);
        if (req.headers.authorization !== `Bearer ${state.token}`) {
          json(res, 401, { message: "Bad credentials" });
          return;
        }
        json(res, ...route(state, url));
      }),
    close: () => server.close(),
  };
}
