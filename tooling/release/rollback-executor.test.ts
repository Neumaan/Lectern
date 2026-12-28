import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { APP_ROUTES } from "@acme/config";
import { createFakeReleaseProviders } from "../../tests/fakes/release-providers.ts";
import { createRollbackExecutor } from "./rollback-executor.ts";
import { parseSmokeReport } from "./smoke.ts";

const predecessorRelease = "a".repeat(40);
const candidate = "c".repeat(40);
const before = { appliedMigrations: ["0001_app_schema.sql", "0002_runtime_settings.sql"], settingsVersion: 4 };
const after = { appliedMigrations: [...before.appliedMigrations, "0003_webhook_events.sql"], settingsVersion: 5 };
const recorded = { schemaVersion: 1, candidate, recordedAt: "2026-12-26T08:00:00.000Z" };
const predecessor = { ...recorded, status: "available", release: predecessorRelease };
const policy = { activationTimeoutMs: 20, activationAttempts: 2, smokeTimeoutMs: 20, versionsTimeoutMs: 20 };
const everywhere = (release: string) => ({ api: release, site: release, guest: release, workspace: release });
const home = { surface: "site", method: "GET", path: APP_ROUTES.home } as const;
const smokeOf = (...findings: unknown[]) =>
  parseSmokeReport({ candidate, qualified: false, identities: everywhere(candidate), findings });
const regression = smokeOf({ category: "isolation", ...home, surface: "guest", expected: 404, observed: 200 });
const regressionOutcome = { result: "failed", cause: "release", categories: ["isolation"] };
let directory: string;

function counter() {
  let next = 0;
  return () => {
    next += 1;
    return `run-${next}`;
  };
}

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "rollback-executor-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

// Staging serves the failing candidate; both releases stay retained on every provider.
function staging(regressedRevisions = [candidate]) {
  const fake = createFakeReleaseProviders({
    retained: {
      site: [predecessorRelease, candidate],
      workspace: [predecessorRelease, candidate],
      api: [predecessorRelease, candidate],
    },
    active: { site: candidate, workspace: candidate, api: candidate },
    versions: after,
    regressedRevisions,
  });
  const logged: unknown[] = [];
  const executor = createRollbackExecutor({
    adapters: fake.adapters,
    policy,
    evidenceDirectory: directory,
    clock: () => new Date("2026-12-26T09:30:00.000Z"),
    runId: counter(),
    log: {
      warn(fields) {
        logged.push(fields);
      },
    },
  });
  return { fake, executor, logged };
}

const evidence = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, "utf8"));
const recover = (executor: ReturnType<typeof staging>["executor"], overrides = {}) =>
  executor.recover({ environment: "staging", candidate, smoke: regression, predecessor, before, ...overrides });

test("reverts both Workers and Render after a candidate regression, repeats smoke and records the versions", async () => {
  const { fake, executor } = staging();
  const { decision, evidenceFile } = await recover(executor);
  expect(decision).toEqual({ action: "stop", reason: "candidate-reverted" });
  expect(fake.served()).toEqual(everywhere(predecessorRelease));
  expect(fake.calls).toEqual([
    "versions",
    `cloudflare activate site ${predecessorRelease}`,
    `cloudflare activate workspace ${predecessorRelease}`,
    `render activate api ${predecessorRelease}`,
    `smoke ${predecessorRelease}`,
    "versions",
  ]);
  expect(await evidence(evidenceFile)).toMatchObject({
    kind: "rollback",
    candidate,
    predecessor: { status: "available", release: predecessorRelease },
    candidateSmoke: regressionOutcome,
    versions: { before, after, restored: after },
    smoke: { result: "passed" },
    identities: everywhere(predecessorRelease),
    result: "candidate-reverted",
  });
});

test.each([
  [
    "an unreachable host",
    { smoke: smokeOf({ category: "unreachable", ...home }) },
    "ambiguous-failure",
    "available",
  ],
  ["a missing predecessor", { predecessor: undefined }, "missing-predecessor", "missing"],
  [
    "a gate record with no safe release",
    { predecessor: { ...recorded, status: "none", reason: "unverified" } },
    "missing-predecessor",
    "none",
  ],
  [
    "an unreadable predecessor",
    { predecessor: { ...predecessor, token: "secret-value" } },
    "invalid-predecessor",
    "invalid",
  ],
])(
  "stops promotion on %s without touching any provider and keeps the evidence",
  async (_case, overrides, reason, status) => {
    const { fake, executor } = staging();
    const { decision, evidenceFile } = await recover(executor, overrides);
    expect(decision).toEqual({ action: "stop", reason });
    expect(fake.calls).toEqual(["versions"]);
    expect(fake.served()).toEqual(everywhere(candidate));
    const written = await readFile(evidenceFile, "utf8");
    expect(JSON.parse(written)).toMatchObject({ predecessor: { status }, activations: [], result: reason });
    expect(written).not.toContain("secret-value");
  },
);

test("stops promotion with sanitized evidence when Render refuses the predecessor on every attempt", async () => {
  const { fake, executor, logged } = staging();
  fake.fail("api", "error", "error");
  const { decision, evidenceFile } = await recover(executor);
  expect(decision).toEqual({ action: "stop", reason: "restore-failed" });
  expect(fake.calls.filter((call) => call.startsWith("smoke"))).toEqual([]);
  const written = await readFile(evidenceFile, "utf8");
  const parsed: unknown = JSON.parse(written);
  expect(parsed).toMatchObject({
    activations: [
      { target: "site", outcome: "activated" },
      { target: "workspace", outcome: "activated" },
      {
        target: "api",
        provider: "render",
        release: predecessorRelease,
        attempts: 2,
        outcome: "failed",
        failure: "error",
      },
    ],
  });
  expect(written).not.toContain("secret-value");
  expect(logged).toEqual(
    [1, 2].map((attempt) => ({ step: "activation", target: "api", attempt, failure: "error" })),
  );
});

test("stops reverting at the first refused target and records which targets were and were not activated", async () => {
  const { fake, executor } = staging();
  fake.fail("site", "error", "error");
  const { decision, evidenceFile } = await recover(executor);
  expect(decision).toEqual({ action: "stop", reason: "restore-failed" });
  expect(fake.served()).toEqual(everywhere(candidate));
  expect(fake.calls.filter((call) => call.includes("activate"))).toEqual([
    `cloudflare activate site ${predecessorRelease}`,
    `cloudflare activate site ${predecessorRelease}`,
  ]);
  expect(await evidence(evidenceFile)).toMatchObject({
    activations: [
      { target: "site", attempts: 2, outcome: "failed", failure: "error" },
      { target: "workspace", attempts: 0, outcome: "skipped" },
      { target: "api", attempts: 0, outcome: "skipped" },
    ],
    result: "restore-failed",
  });
});

test("reverts once and stops when the restored release also fails smoke, so recovery cannot loop", async () => {
  const { fake, executor } = staging([candidate, predecessorRelease]);
  const { decision } = await recover(executor);
  expect(decision).toEqual({ action: "stop", reason: "restore-failed" });
  expect(fake.calls.filter((call) => call.includes("activate"))).toHaveLength(3);
});

test("stops before any revert when the versions after the candidate cannot be read", async () => {
  const { fake, executor } = staging();
  fake.fail("versions", "hang");
  const { decision, evidenceFile } = await recover(executor);
  expect(decision).toEqual({ action: "stop", reason: "versions-unavailable" });
  expect(await evidence(evidenceFile)).toMatchObject({
    stepFailures: [{ step: "versions", failure: "timeout" }],
    versions: { before },
    activations: [],
  });
});

test("redeploys the intended candidate after the rehearsal and verifies every hostname serves it", async () => {
  const { fake, executor } = staging([]);
  await fake.adapters.cloudflare.activate({
    target: "site",
    release: predecessorRelease,
    signal: new AbortController().signal,
  });
  const { result, evidenceFile } = await executor.redeploy({ environment: "staging", candidate });
  expect(result).toBe("redeployed");
  expect(fake.served()).toEqual(everywhere(candidate));
  expect(await evidence(evidenceFile)).toMatchObject({
    kind: "redeploy",
    identities: everywhere(candidate),
    versions: { before: after, restored: after },
    result: "redeployed",
  });
});

test("reports a failed redeploy without reverting when the candidate still fails smoke", async () => {
  const { fake, executor } = staging();
  const { result } = await executor.redeploy({ environment: "staging", candidate });
  expect(result).toBe("redeploy-failed");
  expect(fake.calls.filter((call) => call.includes("activate")).every((call) => call.endsWith(candidate))).toBe(
    true,
  );
});

test("stops recovery and redeploy for a candidate that is not a revision and still keeps sanitized evidence", async () => {
  const { fake, executor } = staging();
  const host = "https://workspace-staging.example.test";
  const recovered = await recover(executor, { candidate: host });
  expect(recovered.decision).toEqual({ action: "stop", reason: "invalid-candidate" });
  const redeployed = await executor.redeploy({ environment: "staging", candidate: host });
  expect(redeployed.result).toBe("invalid-candidate");
  expect(fake.calls.filter((call) => call.includes("activate") || call.startsWith("smoke"))).toEqual([]);
  for (const file of [recovered.evidenceFile, redeployed.evidenceFile]) {
    const written = await readFile(file, "utf8");
    expect(JSON.parse(written)).toMatchObject({ candidate: null, activations: [], result: "invalid-candidate" });
    expect(written).not.toContain("workspace-staging");
  }
});

test.each([
  ["a connection string as a migration", { ...before, appliedMigrations: ["postgres://user:secret-value@db/x"] }],
  ["a settings version given as text", { ...before, settingsVersion: "4" }],
  ["no versions at all", undefined],
])("stops recovery before any provider call on %s recorded before the candidate", async (_case, malformed) => {
  const { fake, executor } = staging();
  const { decision, evidenceFile } = await recover(executor, { before: malformed });
  expect(decision).toEqual({ action: "stop", reason: "invalid-versions" });
  expect(fake.calls).toEqual([]);
  const written = await readFile(evidenceFile, "utf8");
  expect(JSON.parse(written)).toMatchObject({ versions: {}, activations: [], result: "invalid-versions" });
  expect(written).not.toContain("secret-value");
});

test("keeps a separate evidence file for each run that lands on the same millisecond", async () => {
  const { executor } = staging();
  const first = await recover(executor, { predecessor: undefined });
  const second = await recover(executor, { predecessor: undefined });
  expect([first.evidenceFile, second.evidenceFile].map((file) => file.slice(directory.length + 1))).toEqual([
    "rollback-2026-12-26T09-30-00-000Z-run-1.json",
    "rollback-2026-12-26T09-30-00-000Z-run-2.json",
  ]);
});

test("refuses a policy that is not valid before any provider call", () => {
  const { fake } = staging();
  expect(() =>
    createRollbackExecutor({
      adapters: fake.adapters,
      policy: { ...policy, activationAttempts: 99 },
      evidenceDirectory: directory,
      clock: () => new Date(0),
      runId: counter(),
      log: { warn: () => undefined },
    }),
  ).toThrow();
  expect(fake.calls).toEqual([]);
});

test("lets a candidate whose smoke passed proceed without activating any release", async () => {
  const { fake, executor } = staging([]);
  const passed = parseSmokeReport({ candidate, qualified: true, identities: everywhere(candidate), findings: [] });
  const { decision, evidenceFile } = await recover(executor, { smoke: passed });
  expect(decision).toEqual({ action: "proceed" });
  expect(fake.calls.filter((call) => call.includes("activate"))).toEqual([]);
  expect(fake.served()).toEqual(everywhere(candidate));
  expect(await evidence(evidenceFile)).toMatchObject({ kind: "rollback", activations: [], result: "proceed" });
});

test("fails a redeploy without serving anything when the versions cannot be read first", async () => {
  const { fake, executor } = staging([]);
  fake.fail("versions", "hang");
  const { result, evidenceFile } = await executor.redeploy({ environment: "staging", candidate });
  expect(result).toBe("redeploy-failed");
  expect(fake.calls.filter((call) => call.includes("activate"))).toEqual([]);
  const failures = [{ step: "versions", failure: "timeout" }];
  const recorded = { kind: "redeploy", versions: {}, activations: [], stepFailures: failures };
  expect(await evidence(evidenceFile)).toMatchObject({ ...recorded, result: "redeploy-failed" });
});
