import { safeFetch } from "@acme/http";
import { z } from "zod";

export type CheckRunState = { status: string; conclusion: string | null };
export type BranchRelation = "ahead" | "behind" | "identical" | "diverged";

/** The GitHub reads the release gate needs. */
export type GitHubClient = {
  /** The most recent run of the named check on the commit, or `undefined` when it never ran. */
  latestCheckRun(commit: string, name: string): Promise<CheckRunState | undefined>;
  /** Where `head` stands relative to `base`. `behind` or `identical` means `head` is contained in `base`. */
  compare(base: string, head: string): Promise<BranchRelation>;
};

const checkRunsSchema = z.object({
  check_runs: z.array(z.object({ status: z.string(), conclusion: z.string().nullable() })),
});
const compareSchema = z.object({ status: z.enum(["ahead", "behind", "identical", "diverged"]) });

type GitHubSettings = { apiOrigin: string; repository: string; token: string; deadlineMs: number };

export function createGitHubClient(settings: GitHubSettings): GitHubClient {
  async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const result = await safeFetch(`${settings.apiOrigin}/repos/${settings.repository}/${path}`, {
      schema,
      deadlineMs: settings.deadlineMs,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${settings.token}`,
        "user-agent": "slides-release-gate",
        "x-github-api-version": "2022-11-28",
      },
    });
    if (result.isErr()) throw new Error(`GitHub request failed: ${result.error.code}.`);
    return result.value;
  }
  return {
    async latestCheckRun(commit, name) {
      const query = new URLSearchParams({ check_name: name, filter: "latest" });
      return (await get(`commits/${commit}/check-runs?${query}`, checkRunsSchema)).check_runs[0];
    },
    async compare(base, head) {
      const path = `compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}?per_page=1`;
      return (await get(path, compareSchema)).status;
    },
  };
}
