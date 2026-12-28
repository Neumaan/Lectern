import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { evaluatePhaseGate, runPhaseGateCommand } from "./phase-gate.ts";
import { captureOutput } from "./staging-fixture.ts";

const candidate = "ab".repeat(32);
const base = "cd".repeat(32);
const predecessor = "ef".repeat(32);
const identities = (revision: string) => ({ api: revision, guest: revision, site: revision, workspace: revision });
const pass = { candidate, result: "passed", evidence: "runs/reviewed-result" };
const evidence = {
  environment: "staging",
  candidate,
  base,
  recovery: { date: "2026-12-28", result: "passed" },
  smoke: {
    recordedAt: "2026-12-28T10:06:00.000Z",
    report: { candidate, qualified: true, identities: identities(candidate), findings: [] },
  },
  checks: {
    "clean-setup": pass,
    "hosted-checks": pass,
    "staging-deployment": pass,
    "live-access": pass,
    "live-storage": pass,
    "idle-and-monitoring": pass,
    "rollback-safety": pass,
    k6: pass,
    "zap-passive": pass,
    "local-quality": { ...pass, base },
  },
};

test("lists missing live records and treats the recovery waiver as incomplete", () => {
  const { "live-access": _, ...checks } = evidence.checks;
  const result = evaluatePhaseGate({
    ...evidence,
    recovery: { date: "2026-12-26", result: "waived" },
    checks,
  });
  expect(result).toEqual({
    candidate,
    base,
    result: "incomplete",
    blockers: ["live-access", "recovery", "rollback", "redeploy", "final-review"],
  });
});

const versions = { appliedMigrations: ["0001_app_schema.sql"], settingsVersion: 3 };
const observation = {
  recordVersion: 1,
  environment: "staging",
  candidate,
  smoke: { result: "passed" },
  stepFailures: [],
};
const activations = (release: string) => [
  { target: "site", provider: "cloudflare", release, attempts: 1, outcome: "activated" },
  { target: "workspace", provider: "cloudflare", release, attempts: 1, outcome: "activated" },
  { target: "api", provider: "render", release, attempts: 1, outcome: "activated" },
];
const rollback = {
  ...observation,
  runId: "rollback-1",
  recordedAt: "2026-12-28T10:00:00.000Z",
  kind: "rollback",
  result: "candidate-reverted",
  identities: identities(predecessor),
  activations: activations(predecessor),
  predecessor: { status: "available", release: predecessor },
  candidateSmoke: { result: "failed", cause: "release", categories: ["cache"] },
  versions: { before: versions, after: versions, restored: versions },
};
const redeploy = {
  ...observation,
  runId: "redeploy-1",
  recordedAt: "2026-12-28T10:05:00.000Z",
  kind: "redeploy",
  result: "redeployed",
  identities: identities(candidate),
  activations: activations(candidate),
  versions: { before: versions, restored: versions },
};
const review = {
  deploymentIds: {
    api: "dep-abc",
    site: "aec0a6f1-5213-4d67-bb86-aec78fc090c3",
    workspace: "b0617c33-bb15-4f5b-8465-04e30bac422d",
  },
  versions,
  cleanup: "passed",
  unresolvedFindings: 0,
};
const complete = { ...evidence, rollback, redeploy, review };

test("passes coherent evidence and refuses a redeploy that lost a migration", () => {
  expect(evaluatePhaseGate(complete)).toEqual({
    candidate,
    base,
    result: "passed",
    blockers: [],
  });
  const regressed = {
    ...redeploy,
    versions: { before: versions, restored: { ...versions, appliedMigrations: [] } },
  };
  expect(evaluatePhaseGate({ ...complete, redeploy: regressed }).blockers).toEqual(["redeploy"]);
});

test("refuses smoke before redeploy, unresolved findings and a regression hidden by a restore", () => {
  expect(
    evaluatePhaseGate({ ...complete, smoke: { ...evidence.smoke, recordedAt: rollback.recordedAt } }).blockers,
  ).toEqual(["deployment-smoke"]);
  expect(evaluatePhaseGate({ ...complete, review: { ...review, unresolvedFindings: 1 } }).blockers).toEqual([
    "final-review",
  ]);
  const regressed = {
    ...rollback,
    versions: { ...rollback.versions, after: { ...versions, settingsVersion: 2 } },
  };
  expect(evaluatePhaseGate({ ...complete, rollback: regressed }).blockers).toEqual(["rollback", "redeploy"]);
});

test.each([
  { label: "absent", smoke: undefined },
  { label: "foreign", smoke: { ...evidence.smoke, report: { ...evidence.smoke.report, candidate: predecessor } } },
  {
    label: "inconsistent",
    smoke: {
      ...evidence.smoke,
      report: { ...evidence.smoke.report, findings: [{ category: "https", surface: "site" }] },
    },
  },
])("refuses $label final smoke evidence", ({ smoke }) => {
  expect(evaluatePhaseGate({ ...complete, smoke }).blockers).toEqual(["deployment-smoke"]);
});

test.each([
  { ...rollback, environment: "production" },
  { ...rollback, candidate: predecessor },
  { ...rollback, result: "ambiguous-failure" },
  { ...rollback, candidateSmoke: { ...rollback.candidateSmoke, cause: "ambiguous" } },
  { ...rollback, activations: activations(candidate) },
  { ...rollback, activations: [...activations(predecessor), ...activations(predecessor)] },
  { ...rollback, stepFailures: [{ step: "smoke", failure: "timeout" }] },
  { ...rollback, predecessor: { status: "none" } },
  { ...rollback, candidateSmoke: { result: "passed" } },
])("refuses unqualified rollback evidence even if a redeploy is recorded", (unqualified) => {
  expect(evaluatePhaseGate({ ...complete, rollback: unqualified }).blockers).toEqual(["rollback", "redeploy"]);
});

test.each([
  { ...redeploy, recordedAt: "2026-12-28T09:00:00.000Z" },
  { ...redeploy, result: "redeploy-failed" },
  { ...redeploy, versions: { ...redeploy.versions, before: { ...versions, settingsVersion: 2 } } },
])("refuses an unqualified redeployment", (unqualified) => {
  expect(evaluatePhaseGate({ ...complete, redeploy: unqualified }).blockers).toEqual(["redeploy"]);
});

test("rejects mismatched check revisions, local comparison bases and live surface identities", () => {
  const result = evaluatePhaseGate({
    ...evidence,
    smoke: {
      ...evidence.smoke,
      report: { ...evidence.smoke.report, identities: { ...identities(candidate), guest: predecessor } },
    },
    checks: {
      ...evidence.checks,
      k6: { ...pass, candidate: predecessor },
      "local-quality": { ...pass, base: predecessor },
    },
  });
  expect(result.blockers).toEqual([
    "k6",
    "local-quality",
    "deployment-smoke",
    "rollback",
    "redeploy",
    "final-review",
  ]);
});

test("refuses records that can expose raw session details", () => {
  expect(() => evaluatePhaseGate({ ...evidence, recovery: { ...evidence.recovery, message: "private" } })).toThrow(
    "Invalid Phase 5 evidence.",
  );
});

test("requires a reviewed evidence reference for each check", () => {
  expect(() =>
    evaluatePhaseGate({ ...complete, checks: { ...evidence.checks, k6: { candidate, result: "passed" } } }),
  ).toThrow("Invalid Phase 5 evidence.");
  expect(() =>
    evaluatePhaseGate({
      ...complete,
      checks: { ...evidence.checks, k6: { ...pass, evidence: "https://example.test/raw" } },
    }),
  ).toThrow("Invalid Phase 5 evidence.");
});

test("the gate command prints the result and exits 0 only for complete evidence", () => {
  const folder = mkdtempSync(join(tmpdir(), "slides-phase-gate-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const write = (name: string, record: unknown) => {
    writeFileSync(join(folder, name), JSON.stringify(record));
    return join(folder, name);
  };
  const { out, err } = captureOutput();
  expect(runPhaseGateCommand([write("complete.json", complete)])).toBe(0);
  expect(runPhaseGateCommand([write("partial.json", evidence)])).toBe(1);
  expect(out.map((text): unknown => JSON.parse(text))).toEqual([
    { candidate, base, result: "passed", blockers: [] },
    { candidate, base, result: "incomplete", blockers: ["rollback", "redeploy", "final-review"] },
  ]);
  expect(err).toEqual([]);
});

test("the gate command exits 2 for missing usage, an unreadable file or invalid evidence", () => {
  const folder = mkdtempSync(join(tmpdir(), "slides-phase-gate-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, "invalid.json"), JSON.stringify({ ...evidence, base: candidate }));
  const { out, err } = captureOutput();
  const runs = [[], [join(folder, "absent.json")], [join(folder, "invalid.json")], ["a.json", "b.json"]];
  expect(runs.map((args) => runPhaseGateCommand(args))).toEqual([2, 2, 2, 2]);
  expect(out).toEqual([]);
  expect(err).toEqual(
    Array.from({ length: 4 }, () => "Invalid Phase 5 evidence or usage. Supply one evidence JSON file.\n"),
  );
});
