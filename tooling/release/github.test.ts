import { afterEach, expect, test } from "vitest";
import { createGitHubApiFake } from "../../tests/fakes/github-api.ts";
import { createGitHubClient } from "./github.ts";

const commit = "3".repeat(40);
const fake = createGitHubApiFake({
  repository: "owner/slides",
  token: "fixture-token",
  branch: { name: "stage", commits: ["2".repeat(40), commit] },
  checkRuns: {
    [commit]: [
      { name: "Required checks", status: "completed", conclusion: "failure" },
      { name: "Required checks", status: "in_progress", conclusion: null },
    ],
  },
});
afterEach(() => fake.close());

const client = async (token = "fixture-token") =>
  createGitHubClient({ apiOrigin: await fake.start(), repository: "owner/slides", token, deadlineMs: 5_000 });

test("reads the latest check run by name and the commit's place on a branch", async () => {
  const github = await client();
  expect(await github.latestCheckRun(commit, "Required checks")).toEqual({
    status: "in_progress",
    conclusion: null,
  });
  expect(await github.latestCheckRun(commit, "Compatibility checks")).toBeUndefined();
  expect(await github.compare("stage", commit)).toBe("identical");
  expect(await github.compare("2".repeat(40), commit)).toBe("ahead");
  expect(fake.paths).toEqual([
    `/repos/owner/slides/commits/${commit}/check-runs`,
    `/repos/owner/slides/commits/${commit}/check-runs`,
    `/repos/owner/slides/compare/stage...${commit}`,
    `/repos/owner/slides/compare/${"2".repeat(40)}...${commit}`,
  ]);
});

test("fails closed with a sanitized error when GitHub refuses the request", async () => {
  const github = await client("revoked-fixture-token");
  const failure = github.compare("stage", commit);
  await expect(failure).rejects.toThrow("GitHub request failed: UPSTREAM_ERROR.");
  await expect(failure).rejects.not.toThrow("revoked-fixture-token");
});

test("finds a commit on the branch's first-parent history and rejects one merged in from a side branch", async () => {
  const [base, side, merge] = ["1".repeat(40), "5".repeat(40), "6".repeat(40)];
  const merged = createGitHubApiFake({
    repository: "owner/slides",
    token: "fixture-token",
    branch: { name: "stage", commits: [base, merge] },
    merged: { [merge]: [side] },
    elsewhere: [commit],
    checkRuns: {},
  });
  const github = createGitHubClient({
    apiOrigin: await merged.start(),
    repository: "owner/slides",
    token: "fixture-token",
    deadlineMs: 5_000,
  });
  try {
    expect(await github.onFirstParentHistory("stage", merge)).toBe(true);
    expect(await github.onFirstParentHistory("stage", base)).toBe(true);
    expect(await github.onFirstParentHistory("stage", side)).toBe(false);
    expect(await github.onFirstParentHistory("stage", commit)).toBe(false);
    expect(merged.paths.filter((path) => !path.includes("/compare/"))).toEqual([
      "/repos/owner/slides/commits/stage",
      "/repos/owner/slides/commits/stage",
    ]);
  } finally {
    await merged.close();
  }
});
