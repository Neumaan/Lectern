import { APP_ROUTES } from "@acme/config";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createFakeReleaseProviders } from "../../tests/fakes/release-providers.ts";
import { createLoggedRollbackExecutor } from "./rollback-executor.ts";
import { parseSmokeReport } from "./smoke.ts";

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
};
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "rollback-operator-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

// Staging serves the regressed candidate; the logger writes each JSON line into `lines`.
function operator(lines: string[]) {
  const fake = createFakeReleaseProviders({
    retained: { site: releases, workspace: releases, api: releases },
    active: surfaces,
    versions,
    regressedRevisions: [candidate],
  });
  const executor = createLoggedRollbackExecutor(
    {
      adapters: fake.adapters,
      policy: { activationTimeoutMs: 20, activationAttempts: 2, smokeTimeoutMs: 20, versionsTimeoutMs: 20 },
      evidenceDirectory: directory,
      clock: () => new Date("2026-12-26T09:30:00.000Z"),
      runId: () => "run-1",
    },
    { write: (line: string) => void lines.push(line) },
  );
  return { fake, executor };
}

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
