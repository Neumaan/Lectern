import { APP_ROUTES, cacheControl, releaseIdentityHeader } from "@acme/config";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createFakeReleaseProviders } from "../../tests/fakes/release-providers.ts";
import { issuerHost, targetEnv } from "../staging/staging-fixture.ts";
import { writeEvidence, type EvidenceDraft } from "./rollback-evidence.ts";
import { createLoggedRollbackExecutor } from "./rollback-executor.ts";
import { recoverStagingRelease, rehearsalFault, runStagingOperation } from "./rollback-operator.ts";
import { parseSmokeReport, type SmokePlan } from "./smoke.ts";

const predecessorRelease = "a".repeat(40);
const candidate = "c".repeat(40);
const releases = [predecessorRelease, candidate];
const versions = { appliedMigrations: ["0001_app_schema.sql"], settingsVersion: 1 };
const surfaces = { api: candidate, site: candidate, guest: candidate, workspace: candidate };
const leaked = { category: "isolation", surface: "guest", method: "GET", path: APP_ROUTES.home };
const predecessor = {
  schemaVersion: 1,
  candidate,
  recordedAt: "2026-12-26T08:00:00.000Z",
  status: "available",
  release: predecessorRelease,
} as const;
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "rollback-operator-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

// Staging serves the regressed candidate; the logger writes each JSON line into `lines`.
function operator(lines: string[], regressedRevisions: string[] = [candidate]) {
  const fake = createFakeReleaseProviders({
    retained: { site: releases, workspace: releases, api: releases },
    active: surfaces,
    versions,
    regressedRevisions,
  });
  let runId = 0;
  const executor = createLoggedRollbackExecutor(
    {
      adapters: fake.adapters,
      policy: { activationTimeoutMs: 20, activationAttempts: 2, smokeTimeoutMs: 20, versionsTimeoutMs: 20 },
      evidenceDirectory: directory,
      clock: () => new Date("2026-12-26T09:30:00.000Z"),
      runId: () => `run-${++runId}`,
    },
    { write: (line: string) => void lines.push(line) },
  );
  return { fake, executor };
}

function releaseRun(regressed: boolean) {
  const regressions = regressed ? [candidate] : [];
  const { fake, executor } = operator([], regressions);
  const steps = { recover: executor.recover, redeploy: executor.redeploy };
  const reports: string[] = [];
  const run = {
    candidate,
    predecessor,
    executor: steps,
    readVersions: () => Promise.resolve(versions),
    providers: {
      render: { activeId: () => Promise.resolve("api-deploy") },
      cloudflare: { activeId: (target: "site" | "workspace") => Promise.resolve(`${target}-deploy`) },
    },
    write: (line: string) => reports.push(line),
    async smoke(release: string, signal: AbortSignal, fault = false) {
      if (fault) regressions.push(candidate);
      try {
        return parseSmokeReport(await fake.adapters.smoke({ release, signal }));
      } finally {
        if (fault) regressions.pop();
      }
    },
  };
  return { run, fake, reports, regressions, steps };
}

test("a clean staging release reports provider IDs without changing an active deployment", async () => {
  const { run, fake, reports } = releaseRun(false);
  await recoverStagingRelease(run, undefined, false);
  expect(fake.calls).toEqual([`smoke ${candidate}`]);
  expect(reports.map((line): unknown => JSON.parse(line))).toMatchObject([
    {
      candidate,
      deploymentIds: { site: "site-deploy", workspace: "workspace-deploy", api: "api-deploy" },
      versions,
    },
  ]);
});

test("a controlled failure restores the predecessor before redeploying the same candidate", async () => {
  const { run, fake, reports } = releaseRun(false);
  const snapshot = join(directory, "snapshot.json");
  await writeFile(snapshot, JSON.stringify(versions));
  await recoverStagingRelease(run, snapshot, true);
  expect(fake.served()).toEqual(surfaces);
  expect(reports.map((line): unknown => JSON.parse(line))).toMatchObject([
    { decision: { action: "stop", reason: "candidate-reverted" } },
    { result: "redeployed" },
    { candidate, versions },
  ]);
});

test("a real regression restores staging without redeploying the failed candidate", async () => {
  const { run, fake, reports } = releaseRun(true);
  const snapshot = join(directory, "snapshot.json");
  await writeFile(snapshot, JSON.stringify(versions));
  await expect(recoverStagingRelease(run, snapshot, false)).rejects.toThrow(
    "Release stopped after recovery evaluation.",
  );
  expect(fake.served()).toEqual({
    api: predecessorRelease,
    site: predecessorRelease,
    guest: predecessorRelease,
    workspace: predecessorRelease,
  });
  expect(reports.map((line): unknown => JSON.parse(line))).toMatchObject([
    { decision: { action: "stop", reason: "candidate-reverted" } },
  ]);
});

test("a regression without a version snapshot stops before activating its predecessor", async () => {
  const { run, fake, reports } = releaseRun(true);
  await expect(recoverStagingRelease(run, undefined, false)).rejects.toThrow(
    "Release stopped after recovery evaluation.",
  );
  expect(fake.served()).toEqual(surfaces);
  expect(reports.map((line): unknown => JSON.parse(line))).toMatchObject([
    { decision: { action: "stop", reason: "invalid-versions" } },
  ]);
});

test("logs step failures as warnings through @acme/logger when built for the operator", async () => {
  const lines: string[] = [];
  const { fake, executor } = operator(lines);
  fake.fail("api", "error", "error");
  const smoke = parseSmokeReport({
    candidate,
    qualified: false,
    identities: surfaces,
    findings: [{ ...leaked, expected: 404, observed: 200 }],
  });
  const recovery = { environment: "staging", candidate, smoke, predecessor, before: versions } as const;
  expect((await executor.recover(recovery)).decision).toEqual({ action: "stop", reason: "restore-failed" });
  const warning = { level: 40, msg: "Rollback step failed", step: "activation", target: "api", failure: "error" };
  expect(lines.map((line): unknown => JSON.parse(line))).toMatchObject([
    { ...warning, attempt: 1 },
    { ...warning, attempt: 2 },
  ]);
  expect(lines.join("")).not.toContain("secret-value");
});

const plan: SmokePlan = {
  candidate,
  guestPath: "/example/missing",
  adminRoutes: [],
  origins: {
    api: "https://api-staging.example.test",
    site: "https://staging.example.test",
    guest: "https://share-staging.example.test",
    workspace: "https://app-staging.example.test",
  },
};

test("only the candidate site's home observation changes during a rollback rehearsal", async () => {
  const headers = new Headers({ [releaseIdentityHeader]: candidate, "cache-control": cacheControl.revalidate });
  const tested = rehearsalFault(plan, () => Promise.resolve({ headers, status: 200, body: "landing" }));
  const site = await tested("GET", new URL(plan.origins.site));
  const guest = await tested("GET", new URL(plan.origins.guest));
  expect(site?.headers.get("cache-control")).toBe(cacheControl.noStore);
  expect(guest?.headers.get("cache-control")).toBe(cacheControl.revalidate);
  expect(headers.get("cache-control")).toBe(cacheControl.revalidate);
  headers.set(releaseIdentityHeader, "cd".repeat(32));
  expect((await tested("GET", new URL(plan.origins.site)))?.headers.get("cache-control")).toBe(
    cacheControl.revalidate,
  );
});

test("a rehearsal stops when the retained candidate cannot be served again after the revert", async () => {
  const { run, fake, reports, steps } = releaseRun(false);
  const snapshot = join(directory, "snapshot.json");
  await writeFile(snapshot, JSON.stringify(versions));
  const { recover } = steps;
  // Render refuses both attempts to serve the candidate again once the predecessor is restored.
  steps.recover = async (input) => {
    const recovered = await recover(input);
    fake.fail("api", "error", "error");
    return recovered;
  };
  await expect(recoverStagingRelease(run, snapshot, true)).rejects.toThrow(
    "Retained candidate redeployment failed.",
  );
  expect(fake.served().api).toBe(predecessorRelease);
  expect(reports.map((line): unknown => JSON.parse(line))).toMatchObject([
    { decision: { action: "stop", reason: "candidate-reverted" } },
    { result: "redeploy-failed" },
  ]);
});

test("a rehearsal stops without a release report when the final smoke after redeploying fails", async () => {
  const { run, reports, regressions, steps } = releaseRun(false);
  const snapshot = join(directory, "snapshot.json");
  await writeFile(snapshot, JSON.stringify(versions));
  const { redeploy } = steps;
  steps.redeploy = async (input) => {
    const redeployed = await redeploy(input);
    regressions.push(candidate);
    return redeployed;
  };
  await expect(recoverStagingRelease(run, snapshot, true)).rejects.toThrow("Final release smoke did not qualify.");
  expect(reports.map((line): unknown => JSON.parse(line))).toMatchObject([
    { decision: { action: "stop", reason: "candidate-reverted" } },
    { result: "redeployed" },
  ]);
});

const unavailable = { schemaVersion: 1, candidate, recordedAt: predecessor.recordedAt, status: "none" } as const;

// The operator's settings as the release workflow passes them, with synthetic secrets and no reachable host.
function stagingEnv(overrides: Record<string, string> = {}) {
  return {
    STAGING_BASE_DOMAIN: "owner-domain.example",
    CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
    NEON_STAGING_HOST: "ep-quiet-field-a1b2c3.us-east-1.aws.neon.tech",
    NEON_STAGING_DATABASE: "lectern_staging",
    CLERK_STAGING_ISSUER: `https://${issuerHost}`,
    CLERK_STAGING_PUBLISHABLE_KEY: `pk_test_${btoa(`${issuerHost}$`)}`,
    ...targetEnv("migration"),
    ...targetEnv("objects"),
    APP_ENVIRONMENT: "staging",
    RENDER_API_KEY: "synthetic-render-key",
    RENDER_SERVICE_ID: "srv-fixture",
    CLOUDFLARE_API_TOKEN: "synthetic-cloudflare-token",
    RELEASE_CANDIDATE: candidate,
    RELEASE_GUEST_PATH: "/unavailable-artifact/unavailable-content",
    RELEASE_REQUEST_TIMEOUT_MS: "1000",
    RELEASE_EVIDENCE_DIRECTORY: directory,
    RELEASE_PREDECESSOR: JSON.stringify({ ...unavailable, reason: "unidentified-surface" }),
    ...overrides,
  };
}

test("the operator refuses an unknown command, or a snapshot or redeploy without a file, after reading its settings", async () => {
  for (const [command, file] of [
    ["deploy", "evidence.json"],
    ["snapshot", undefined],
    ["redeploy", undefined],
  ]) {
    await expect(runStagingOperation(command, file, stagingEnv())).rejects.toThrow(
      "Use migrate, snapshot, render, recover or redeploy.",
    );
  }
});

test("the operator runs only against staging and only for the predecessor recorded for its candidate", async () => {
  await expect(
    runStagingOperation("deploy", undefined, stagingEnv({ APP_ENVIRONMENT: "production" })),
  ).rejects.toThrow(/staging/u);
  const other = JSON.stringify({ ...unavailable, candidate: "d".repeat(40), reason: "unidentified-surface" });
  await expect(
    runStagingOperation("recover", undefined, stagingEnv({ RELEASE_PREDECESSOR: other })),
  ).rejects.toThrow("Predecessor record belongs to a different release.");
});

const evidenceDraft: EvidenceDraft = {
  kind: "rollback",
  environment: "staging",
  candidate,
  versions: {},
  activations: [],
  stepFailures: [],
  result: "candidate-reverted",
};

test.each([
  ["a redeploy record", { kind: "redeploy", result: "redeployed" }],
  ["a production rollback", { environment: "production" }],
  ["another candidate's rollback", { candidate: "d".repeat(40) }],
  ["a rollback that did not revert", { result: "restore-failed" }],
] as const)("the operator redeploys nothing from %s", async (_case, overrides) => {
  const file = await writeEvidence(
    join(directory, "evidence"),
    { recordedAt: new Date(predecessor.recordedAt), runId: "run-1" },
    { ...evidenceDraft, ...overrides },
  );
  await expect(runStagingOperation("redeploy", file, stagingEnv())).rejects.toThrow(
    "A successful rollback record for this staging candidate is required.",
  );
});
