import { defaultLimits, limitsFor } from "@acme/config";
import { afterEach, expect, test } from "vitest";
import { createGitHubApiFake, type FakeCheckRun } from "../../tests/fakes/github-api.ts";
import { evaluateReleaseGate, type GateRequest } from "./gate.ts";
import { createGitHubClient } from "./github.ts";

const sha = (digit: string) => digit.repeat(40);
const [unverified, predecessor, candidate, offBranch] = [sha("1"), sha("2"), sha("3"), sha("4")];
const [mergedIn, merge] = [sha("5"), sha("6")];
const green = (name: string): FakeCheckRun => ({ name, status: "completed", conclusion: "success" });
const requiredChecks = ["Required checks", "Compatibility checks"];
const recordedAt = "2026-12-26T06:30:00.000Z";

const fake = createGitHubApiFake({
  repository: "owner/slides",
  token: "fixture-token",
  branch: { name: "stage", commits: [unverified, predecessor, candidate, merge] },
  merged: { [merge]: [mergedIn] },
  elsewhere: [offBranch],
  checkRuns: {
    [unverified]: [
      green("Required checks"),
      { name: "Compatibility checks", status: "completed", conclusion: "failure" },
    ],
    [predecessor]: requiredChecks.map(green),
    [candidate]: [
      { name: "Required checks", status: "completed", conclusion: "failure" },
      ...requiredChecks.map(green),
      { name: "Built browser tests", status: "in_progress", conclusion: null },
      { name: "Docs build", status: "completed", conclusion: null },
    ],
    [offBranch]: requiredChecks.map(green),
    [mergedIn]: requiredChecks.map(green),
  },
});
let apiOrigin: string | undefined;
afterEach(async () => {
  fake.paths.length = 0;
  apiOrigin = undefined;
  await fake.close();
});

const deployedAt = (release: string | null) => ({
  api: release,
  site: release,
  guest: release,
  workspace: release,
});

async function gate(overrides: Partial<GateRequest> = {}) {
  const github = createGitHubClient({
    apiOrigin: (apiOrigin ??= await fake.start()),
    repository: "owner/slides",
    token: "fixture-token",
    http: limitsFor("http", defaultLimits),
  });
  const request: GateRequest = {
    candidate,
    trigger: "workflow_dispatch",
    branch: "stage",
    requiredChecks,
    migration: "not-run",
    deployed: deployedAt(predecessor),
    ...overrides,
  };
  return evaluateReleaseGate(request, { github, clock: () => new Date(recordedAt) });
}

test("admits a manual stage candidate with green checks and records the deployed predecessor", async () => {
  expect(await gate()).toEqual({
    verdict: "ready-to-migrate",
    refusals: [],
    predecessor: { schemaVersion: 1, status: "available", candidate, release: predecessor, recordedAt },
  });
  expect((await gate({ migration: "success" })).verdict).toBe("ready-to-deploy");
});

test.each([
  ["failure", "Migrations ended with failure. Deployment stops."],
  ["cancelled", "Migrations ended with cancelled. Deployment stops."],
  ["skipped", "Migrations ended with skipped. Deployment stops."],
] as const)("refuses deployment after migrations end with %s", async (migration, message) => {
  expect(await gate({ migration })).toMatchObject({
    verdict: "refused",
    refusals: [{ reason: "migration-failed", message }],
  });
});

test.each(["push", "schedule", "pull_request"])("refuses a %s trigger", async (trigger) => {
  expect((await gate({ trigger })).refusals).toEqual([
    { reason: "not-manual", message: `Releases start only from a manual workflow_dispatch run, not ${trigger}.` },
  ]);
});

test.each([
  ["is not on the release branch", offBranch],
  ["was merged in from a side branch, so it is off the first-parent history", mergedIn],
])("refuses a candidate that %s", async (_case, ref) => {
  expect((await gate({ candidate: ref })).refusals).toEqual([
    { reason: "not-on-branch", message: `Candidate ${ref} is not on the first-parent history of stage.` },
  ]);
});

test("refuses a candidate whose latest required check runs are not all green", async () => {
  const decision = await gate({ requiredChecks: [...requiredChecks, "Built browser smoke"] });
  expect(decision.verdict).toBe("refused");
  expect(decision.refusals).toEqual([
    { reason: "check-not-run", message: "Required check Built browser smoke has not run on the candidate." },
  ]);
  expect((await gate({ candidate: unverified, deployed: deployedAt(null) })).refusals).toEqual([
    { reason: "check-failed", message: "Required check Compatibility checks concluded failure on the candidate." },
  ]);
  expect((await gate({ requiredChecks: ["Built browser tests", "Docs build"] })).refusals).toEqual([
    { reason: "check-incomplete", message: "Required check Built browser tests is in_progress on the candidate." },
    { reason: "check-failed", message: "Required check Docs build concluded nothing on the candidate." },
  ]);
  expect((await gate({ requiredChecks: [] })).refusals).toEqual([
    { reason: "no-required-checks", message: "No required checks are configured." },
  ]);
});

test.each(["stage", "3333333", sha("0"), sha("A")])(
  "refuses the ambiguous candidate %s before asking GitHub",
  async (ref) => {
    expect((await gate({ candidate: ref })).refusals).toEqual([
      { reason: "invalid-candidate", message: "The candidate must be a full commit SHA." },
    ]);
    expect(fake.paths).toEqual([]);
  },
);

test.each([
  [{ ...deployedAt(predecessor), workspace: unverified }, "mixed-revisions"],
  [{ ...deployedAt(predecessor), api: null }, "unidentified-surface"],
  [deployedAt(candidate), "candidate-already-deployed"],
  [deployedAt(offBranch), "not-an-ancestor"],
  [deployedAt(unverified), "unverified"],
] as const)("records no compatible predecessor when the deployment is %o", async (deployed, reason) => {
  const decision = await gate({ deployed });
  expect(decision.verdict).toBe("ready-to-migrate");
  expect(decision.predecessor).toEqual({ schemaVersion: 1, status: "none", candidate, reason, recordedAt });
});
