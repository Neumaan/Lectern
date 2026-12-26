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

test("models a merge commit's first and second parents with GitHub's commit and compare counts", async () => {
  const merged = createGitHubApiFake({
    repository: "owner/repo",
    token: "fixture-token",
    branch: { name: "stage", commits: ["a1", "m3"] },
    merged: { m3: ["s2"] },
    checkRuns: {},
  });
  const origin = await merged.start();
  try {
    const parents = (shas: string[]) => shas.map((sha) => ({ sha }));
    expect((await get(origin, "/repos/owner/repo/commits/stage")).body).toEqual({
      sha: "m3",
      parents: parents(["a1", "s2"]),
    });
    expect((await get(origin, "/repos/owner/repo/commits/s2")).body).toEqual({
      sha: "s2",
      parents: parents(["a1"]),
    });
    expect((await get(origin, "/repos/owner/repo/commits/a1")).body).toEqual({ sha: "a1", parents: [] });
    expect((await get(origin, "/repos/owner/repo/commits/ffff")).status).toBe(404);
    expect((await get(origin, "/repos/owner/repo/compare/stage...s2")).body).toEqual({
      status: "behind",
      ahead_by: 0,
      behind_by: 1,
    });
    expect((await get(origin, "/repos/owner/repo/compare/stage...a1")).body).toMatchObject({ behind_by: 2 });
    expect((await get(origin, "/repos/owner/repo/compare/s2...m3")).body).toEqual({
      status: "ahead",
      ahead_by: 1,
      behind_by: 0,
    });
  } finally {
    await merged.close();
  }
});
