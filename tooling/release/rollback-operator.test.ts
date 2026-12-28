import { APP_ROUTES, cacheControl, releaseIdentityHeader } from "@acme/config";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createFakeReleaseProviders } from "../../tests/fakes/release-providers.ts";
import { createLoggedRollbackExecutor } from "./rollback-executor.ts";
import { recoverStagingRelease, rehearsalFault } from "./rollback-operator.ts";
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
  const reports: string[] = [];
  const run = {
    candidate,
    predecessor,
    executor,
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
  return { run, fake, reports };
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
