import { afterEach, expect, test } from "vitest";
import { createGitHubApiFake } from "./github-api.ts";

const fake = createGitHubApiFake({
  repository: "owner/repo",
  token: "fixture-token",
  branch: { name: "stage", commits: ["a1", "b2"] },
  elsewhere: ["c3"],
  checkRuns: {
    b2: [
      { name: "Required checks", status: "completed", conclusion: "failure" },
      { name: "Required checks", status: "completed", conclusion: "success" },
    ],
  },
});
afterEach(() => fake.close());

const get = async (origin: string, path: string, token = "fixture-token") => {
  const response = await fetch(origin + path, { headers: { authorization: `Bearer ${token}` } });
  const body: unknown = await response.json();
  return { status: response.status, body };
};

test("serves the latest check run and branch ancestry in GitHub's response shapes", async () => {
  const origin = await fake.start();
  const latest = await get(
    origin,
    "/repos/owner/repo/commits/b2/check-runs?check_name=Required+checks&filter=latest",
  );
  expect(latest.body).toEqual({
    total_count: 1,
    check_runs: [{ id: 2, head_sha: "b2", name: "Required checks", status: "completed", conclusion: "success" }],
  });
  expect((await get(origin, "/repos/owner/repo/compare/stage...a1")).body).toMatchObject({ status: "behind" });
  expect((await get(origin, "/repos/owner/repo/compare/a1...b2")).body).toMatchObject({ status: "ahead" });
  expect((await get(origin, "/repos/owner/repo/compare/stage...c3")).body).toMatchObject({ status: "diverged" });
  expect((await get(origin, "/repos/owner/repo/compare/stage...ffff")).status).toBe(404);
  expect((await get(origin, "/repos/owner/repo/compare/stage...a1", "wrong")).status).toBe(401);
});
