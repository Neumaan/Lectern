import type { ServerResponse } from "node:http";
import { createLocalHttpServerHarness } from "./local-http-server.ts";

// Response shapes follow the GitHub REST documentation for
// GET /repos/{owner}/{repo}/commits/{ref}/check-runs and GET /repos/{owner}/{repo}/compare/{basehead}.
export type FakeCheckRun = {
  name: string;
  status: "queued" | "in_progress" | "completed";
  conclusion: "success" | "failure" | "cancelled" | "skipped" | "timed_out" | null;
};

export type GitHubApiFakeState = {
  repository: string;
  token: string;
  /** Commits on the branch, oldest first. */
  branch: { name: string; commits: readonly string[] };
  /** Commits that exist but are not on the branch. */
  elsewhere?: readonly string[];
  /** Check runs per commit, oldest first. Reruns repeat a name. */
  checkRuns: Readonly<Record<string, readonly FakeCheckRun[]>>;
};

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function compareStatus(state: GitHubApiFakeState, base: string, head: string) {
  const commits = state.branch.commits;
  const position = (ref: string) => (ref === state.branch.name ? commits.length - 1 : commits.indexOf(ref));
  const [from, to] = [position(base), position(head)];
  const known = (ref: string, index: number) => index >= 0 || state.elsewhere?.includes(ref) === true;
  if (!known(base, from) || !known(head, to)) return undefined;
  if (from < 0 || to < 0) return "diverged";
  if (from === to) return "identical";
  return to > from ? "ahead" : "behind";
}

function checkRunsBody(state: GitHubApiFakeState, commit: string, query: URLSearchParams) {
  const runs = (state.checkRuns[commit] ?? [])
    .map((run, index) => ({ id: index + 1, head_sha: commit, ...run }))
    .filter((run) => run.name === query.get("check_name"));
  const listed = query.get("filter") === "latest" ? runs.slice(-1) : runs;
  return { total_count: listed.length, check_runs: [...listed].reverse() };
}

function route(state: GitHubApiFakeState, url: URL): [number, unknown] {
  const prefix = `/repos/${state.repository}/`;
  const path = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : "";
  const checks = /^commits\/([0-9a-f]+)\/check-runs$/u.exec(path);
  if (checks !== null) return [200, checkRunsBody(state, checks[1] ?? "", url.searchParams)];
  const compare = /^compare\/([^.]+)\.\.\.([^.]+)$/u.exec(path);
  const status = compare === null ? undefined : compareStatus(state, compare[1] ?? "", compare[2] ?? "");
  if (status === undefined) return [404, { message: "Not Found" }];
  return [200, { status, ahead_by: status === "ahead" ? 1 : 0, behind_by: status === "behind" ? 1 : 0 }];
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
