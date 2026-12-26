import fc from "fast-check";
import { expect, test } from "vitest";
import { decideRollback, type RollbackInput, type VersionState } from "./rollback.ts";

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
  share: revision,
  workspace: revision,
});
const restored = { smoke: { result: "passed" }, identities: servedBy(release), versions: after } as const;

function input(overrides: Partial<RollbackInput> = {}): RollbackInput {
  return {
    candidate,
    smoke: { result: "failed", attribution: "candidate" },
    predecessor,
    versions: { before, after },
    ...overrides,
  };
}

test("lets a candidate whose smoke passed proceed", () => {
  expect(decideRollback(input({ smoke: { result: "passed" } }))).toEqual({ action: "proceed" });
});

test("reverts both Workers and Render to the recorded predecessor after a candidate regression", () => {
  expect(decideRollback(input())).toEqual({ action: "revert", targets: ["site", "workspace", "api"], release });
});

test.each([
  ["provider", "provider_outage"],
  ["unknown", "ambiguous_failure"],
] as const)("stops promotion when smoke fails with %s attribution", (attribution, reason) => {
  expect(decideRollback(input({ smoke: { result: "failed", attribution } }))).toEqual({ action: "stop", reason });
});

test.each([
  ["no record", undefined, "missing_predecessor"],
  ["a gate record with no safe release", noneRecord, "missing_predecessor"],
  ["a record with unknown fields", { ...predecessor, token: "redacted" }, "invalid_predecessor"],
  ["a newer record schema", { ...predecessor, schemaVersion: 2 }, "invalid_predecessor"],
  ["an all-zero revision", { ...predecessor, release: "0".repeat(40) }, "invalid_predecessor"],
  [
    "a record made for another candidate",
    { ...predecessor, candidate: "b".repeat(40) },
    "incompatible_predecessor",
  ],
  ["the candidate itself", { ...predecessor, release: candidate }, "incompatible_predecessor"],
])("stops promotion instead of reverting to %s", (_case, record, reason) => {
  expect(decideRollback(input({ predecessor: record }))).toEqual({ action: "stop", reason });
});

test.each([
  ["a migration disappears", { ...after, appliedMigrations: ["0001_app_schema.sql"] }],
  ["the settings version goes back", { ...after, settingsVersion: 3 }],
])("stops promotion when %s during the candidate release", (_case, regressed) => {
  for (const smoke of [{ result: "passed" }, { result: "failed", attribution: "candidate" }] as const) {
    expect(decideRollback(input({ smoke, versions: { before, after: regressed } }))).toEqual({
      action: "stop",
      reason: "version_regressed",
    });
  }
});

test("stops promotion when the versions after the candidate cannot be read", () => {
  expect(decideRollback(input({ versions: { before, after: undefined } }))).toEqual({
    action: "stop",
    reason: "versions_unavailable",
  });
});

test("stops promotion as reverted once every surface serves the predecessor and smoke passes", () => {
  expect(decideRollback(input({ restore: restored }))).toEqual({ action: "stop", reason: "candidate_reverted" });
});

test.each([
  ["smoke fails again", { ...restored, smoke: { result: "failed", attribution: "unknown" } }],
  ["smoke never ran", { ...restored, smoke: undefined }],
  [
    "the share hostname still serves the candidate",
    { ...restored, identities: { ...servedBy(release), share: candidate } },
  ],
  ["a surface reports no identity", { ...restored, identities: { ...servedBy(release), api: null } }],
  ["the versions cannot be read", { ...restored, versions: undefined }],
  ["a migration disappears", { ...restored, versions: before }],
  ["the settings version goes back", { ...restored, versions: { ...after, settingsVersion: 3 } }],
] as const)("reports a failed restore when %s", (_case, restore) => {
  expect(decideRollback(input({ restore }))).toEqual({ action: "stop", reason: "restore_failed" });
});

test("never accepts a restore that was not a decided revert, so recovery cannot loop", () => {
  for (const overrides of [{ smoke: { result: "passed" } }, { predecessor: undefined }] as const) {
    expect(decideRollback(input({ ...overrides, restore: restored }))).toEqual({
      action: "stop",
      reason: "restore_failed",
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
const smokeOutcome = fc.oneof(
  fc.constant({ result: "passed" } as const),
  fc.record({
    result: fc.constant("failed" as const),
    attribution: fc.constantFrom("candidate", "provider", "unknown"),
  }),
);
const keeps = (from: VersionState, to: VersionState) =>
  to.settingsVersion >= from.settingsVersion &&
  from.appliedMigrations.every((name) => to.appliedMigrations.includes(name));

test("never proceeds, reverts or reports a restore when a migration or settings version went back", () => {
  fc.assert(
    fc.property(
      smokeOutcome,
      versionState,
      versionState,
      fc.option(versionState),
      (smoke, from, to, restoredTo) => {
        const restore = restoredTo === null ? undefined : { ...restored, versions: restoredTo };
        const decision = decideRollback(input({ smoke, versions: { before: from, after: to }, restore }));
        const accepted = decision.action !== "stop" || decision.reason === "candidate_reverted";
        const kept = keeps(from, to) && (restore === undefined || keeps(to, restore.versions));
        expect(accepted && !kept).toBe(false);
      },
    ),
  );
});
