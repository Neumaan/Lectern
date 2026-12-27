import { safeFetch, type HttpBudget } from "@acme/http";
import { z } from "zod";

type CheckRunState = { status: string; conclusion: string | null };
type BranchRelation = "ahead" | "behind" | "identical" | "diverged";

/** The GitHub reads the release gate needs. */
export type GitHubClient = {
  /** The most recent run of the named check on the commit, or `undefined` when it never ran. */
  latestCheckRun(commit: string, name: string): Promise<CheckRunState | undefined>;
  /** Where `head` stands relative to `base`. `behind` or `identical` means `head` is contained in `base`. */
  compare(base: string, head: string): Promise<BranchRelation>;
  /**
   * Whether `commit` is the branch head or one of its first parents, the commits that check runs on the
   * branch attach to. A commit merged in from a side branch is an ancestor but not on this history.
   */
  onFirstParentHistory(branch: string, commit: string): Promise<boolean>;
};

const checkRunsSchema = z.object({
  check_runs: z.array(z.object({ status: z.string(), conclusion: z.string().nullable() })),
});
const compareSchema = z.object({
  status: z.enum(["ahead", "behind", "identical", "diverged"]),
  behind_by: z.int().nonnegative(),
});
const commitSchema = z.object({ parents: z.array(z.object({ sha: z.string() })) });

async function walkFirstParents(
  branch: string,
  commit: string,
  relation: z.infer<typeof compareSchema>,
  readCommit: (ref: string) => Promise<z.infer<typeof commitSchema>>,
) {
  if (relation.status === "identical") return true;
  if (relation.status !== "behind") return false;
  // Every first parent between the head and the commit is a commit the branch has and the commit
  // lacks, so the walk is never longer than behind_by.
  let current = branch;
  for (let step = 0; step < relation.behind_by; step += 1) {
    const parent = (await readCommit(current)).parents[0]?.sha;
    if (parent === undefined) return false;
    if (parent === commit) return true;
    current = parent;
  }
  return false;
}

type GitHubSettings = {
  apiOrigin: string;
  repository: string;
  token: string;
  /** The release process's HTTP budget. Every GitHub read is a GET, so it retries within this budget. */
  http: HttpBudget;
};

export function createGitHubClient(settings: GitHubSettings): GitHubClient {
  async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const result = await safeFetch(`${settings.apiOrigin}/repos/${settings.repository}/${path}`, {
      schema,
      ...settings.http,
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
  const compare = (base: string, head: string) =>
    get(`compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}?per_page=1`, compareSchema);
  return {
    async latestCheckRun(commit, name) {
      const query = new URLSearchParams({ check_name: name, filter: "latest" });
      return (await get(`commits/${commit}/check-runs?${query}`, checkRunsSchema)).check_runs[0];
    },
    async compare(base, head) {
      return (await compare(base, head)).status;
    },
    async onFirstParentHistory(branch, commit) {
      return walkFirstParents(branch, commit, await compare(branch, commit), (ref) =>
        get(`commits/${encodeURIComponent(ref)}`, commitSchema),
      );
    },
  };
}
