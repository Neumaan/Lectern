import { APP_ROUTES } from "@acme/config";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { decideRollback, type RollbackInput, type SmokeOutcome, type VersionState } from "./rollback.ts";
import type { SmokeFinding, SmokeReport } from "./smoke.ts";

const candidate = "c".repeat(40);
const release = "a".repeat(40);
const before = { appliedMigrations: ["0001_app_schema.sql", "0002_runtime_settings.sql"], settingsVersion: 4 };
const after = { appliedMigrations: [...before.appliedMigrations, "0003_webhook_events.sql"], settingsVersion: 4 };
// The record ticket 14's release gate writes when it admits the candidate.
const predecessor = {
  schemaVersion: 1,
  candidate,
  recordedAt: "2026-12-20T10:00:00.000Z",
  status: "available",
  release,
};
const { release: _release, ...recorded } = predecessor;
const noneRecord = { ...recorded, status: "none", reason: "not-an-ancestor" };
const servedBy = (revision: string | null) => ({
  api: revision,
  site: revision,
  guest: revision,
  workspace: revision,
});
const home = { surface: "site", method: "GET", path: APP_ROUTES.home } as const;
const leaked = { category: "isolation", ...home, surface: "guest", expected: 404, observed: 200 } as const;
const report = (findings: readonly SmokeFinding[], revision = candidate): SmokeReport => ({
  candidate: revision,
  qualified: findings.length === 0,
  identities: servedBy(revision),
  findings: [...findings],
});
const restored = { smoke: { result: "passed" }, identities: servedBy(release), versions: after } as const;
const failedAgain: SmokeOutcome = { result: "failed", cause: "ambiguous", categories: ["unreachable"] };

function input(overrides: Partial<RollbackInput> = {}): RollbackInput {
  return {
    candidate,
    smoke: report([leaked]),
    predecessor,
    versions: { before, after },
    ...overrides,
  };
}

test("lets a candidate whose smoke passed proceed", () => {
  expect(decideRollback(input({ smoke: report([]) }))).toEqual({ action: "proceed" });
});

test("reverts both Workers and Render to the recorded predecessor after a candidate regression", () => {
  expect(decideRollback(input())).toEqual({ action: "revert", targets: ["site", "workspace", "api"], release });
});

test.each<[string, SmokeFinding]>([
  ["a guest host serving another host's route", leaked],
  [
    "an operator route answering",
    { category: "admin-route", ...home, surface: "api", expected: 404, observed: 200 },
  ],
  ["a signed-out path that does not redirect", { category: "redirect", ...home, expected: APP_ROUTES.signIn }],
  ["a wrong cache header", { category: "cache", ...home, expected: "no-store", observed: null }],
  ["a missing noindex header", { category: "indexing", ...home }],
  ["a home page without a fingerprinted asset", { category: "asset", ...home }],
  ["a probe answering a wrong non-5xx status", { category: "status", ...home, expected: 200, observed: 404 }],
  [
    "a probe answering 499, just below the 5xx range",
    { category: "status", ...home, expected: 200, observed: 499 },
  ],
])("treats %s as caused by the new release and reverts", (_case, finding) => {
  expect(decideRollback(input({ smoke: report([finding]) }))).toMatchObject({ action: "revert", release });
});

test.each<[string, SmokeFinding]>([
  ["an unreachable host", { category: "unreachable", ...home }],
  ["a probe answering 5xx", { category: "status", ...home, expected: 200, observed: 502 }],
  ["a probe answering exactly 500", { category: "status", ...home, expected: 200, observed: 500 }],
  ["a plain-HTTP origin", { category: "https", surface: "site" }],
  [
    "a surface serving another release",
    { category: "identity", surface: "api", expected: candidate, observed: null },
  ],
])("stops promotion as ambiguous on %s, even beside a release finding", (_case, finding) => {
  for (const findings of [[finding], [leaked, finding]]) {
    expect(decideRollback(input({ smoke: report(findings) }))).toEqual({
      action: "stop",
      reason: "ambiguous-failure",
    });
  }
});

test("stops promotion as ambiguous when smoke did not qualify the release yet names no finding", () => {
  expect(decideRollback(input({ smoke: { ...report([]), qualified: false } }))).toEqual({
    action: "stop",
    reason: "ambiguous-failure",
  });
});

test("stops promotion when the smoke report checked another release", () => {
  for (const smoke of [report([leaked], release), report([], release)]) {
    expect(decideRollback(input({ smoke }))).toEqual({ action: "stop", reason: "unmatched-smoke" });
  }
});

test.each(["main", "https://api-staging.example.test", "0".repeat(40)])(
  "stops promotion before anything else for the invalid candidate %s",
  (invalid) => {
    expect(decideRollback(input({ candidate: invalid, smoke: report([leaked], invalid) }))).toEqual({
      action: "stop",
      reason: "invalid-candidate",
    });
  },
);

test.each([
  ["no record", undefined, "missing-predecessor"],
  ["a gate record with no safe release", noneRecord, "missing-predecessor"],
  ["a record with unknown fields", { ...predecessor, token: "redacted" }, "invalid-predecessor"],
  ["a newer record schema", { ...predecessor, schemaVersion: 2 }, "invalid-predecessor"],
  ["an all-zero revision", { ...predecessor, release: "0".repeat(40) }, "invalid-predecessor"],
  [
    "a record made for another candidate",
    { ...predecessor, candidate: "b".repeat(40) },
    "incompatible-predecessor",
  ],
  ["the candidate itself", { ...predecessor, release: candidate }, "incompatible-predecessor"],
])("stops promotion instead of reverting to %s", (_case, record, reason) => {
  expect(decideRollback(input({ predecessor: record }))).toEqual({ action: "stop", reason });
});

test.each([
  ["a migration disappears", { ...after, appliedMigrations: ["0001_app_schema.sql"] }],
  ["the settings version goes back", { ...after, settingsVersion: 3 }],
])("stops promotion when %s during the candidate release", (_case, regressed) => {
  for (const smoke of [report([]), report([leaked])]) {
    expect(decideRollback(input({ smoke, versions: { before, after: regressed } }))).toEqual({
      action: "stop",
      reason: "version-regressed",
    });
  }
});

test("stops promotion when the versions after the candidate cannot be read", () => {
  expect(decideRollback(input({ versions: { before, after: undefined } }))).toEqual({
    action: "stop",
    reason: "versions-unavailable",
  });
});

test("stops promotion as reverted once every surface serves the predecessor and smoke passes", () => {
  expect(decideRollback(input({ restore: restored }))).toEqual({ action: "stop", reason: "candidate-reverted" });
});

test.each([
  ["smoke fails again", { ...restored, smoke: failedAgain }],
  ["smoke never ran", { ...restored, smoke: undefined }],
  [
    "the guest hostname still serves the candidate",
    { ...restored, identities: { ...servedBy(release), guest: candidate } },
  ],
  ["a surface reports no identity", { ...restored, identities: { ...servedBy(release), api: null } }],
  ["the versions cannot be read", { ...restored, versions: undefined }],
  ["a migration disappears", { ...restored, versions: before }],
  ["the settings version goes back", { ...restored, versions: { ...after, settingsVersion: 3 } }],
] as const)("reports a failed restore when %s", (_case, restore) => {
  expect(decideRollback(input({ restore }))).toEqual({ action: "stop", reason: "restore-failed" });
});

test("never accepts a restore that was not a decided revert, so recovery cannot loop", () => {
  for (const overrides of [{ smoke: report([]) }, { predecessor: undefined }]) {
    expect(decideRollback(input({ ...overrides, restore: restored }))).toEqual({
      action: "stop",
      reason: "restore-failed",
    });
  }
});

const migrationName = fc.constantFrom(
  "0001_app_schema.sql",
  "0002_runtime_settings.sql",
  "0003_webhook_events.sql",
  "0004_tenant_index.concurrent.sql",
);
const versionState: fc.Arbitrary<VersionState> = fc.record({
  appliedMigrations: fc.uniqueArray(migrationName, { maxLength: 4 }),
  settingsVersion: fc.nat({ max: 6 }),
});
const smokeReport = fc.constantFrom(report([]), report([leaked]), report([{ category: "unreachable", ...home }]));
const keeps = (from: VersionState, to: VersionState) =>
  to.settingsVersion >= from.settingsVersion &&
  from.appliedMigrations.every((name) => to.appliedMigrations.includes(name));

test("never proceeds, reverts or reports a restore when a migration or settings version went back", async () => {
  await fc.assert(
    fc.property(
      smokeReport,
      versionState,
      versionState,
      fc.option(versionState),
      (smoke, from, to, restoredTo) => {
        const restore = restoredTo === null ? undefined : { ...restored, versions: restoredTo };
        const decision = decideRollback(input({ smoke, versions: { before: from, after: to }, restore }));
        const accepted = decision.action !== "stop" || decision.reason === "candidate-reverted";
        const kept = keeps(from, to) && (restore === undefined || keeps(to, restore.versions));
        expect(accepted && !kept).toBe(false);
      },
    ),
  );
});
