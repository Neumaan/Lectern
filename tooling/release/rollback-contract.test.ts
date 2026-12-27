import { APP_ROUTES } from "@acme/config";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readReleasePredecessor, writeReleasePredecessor } from "./predecessor.ts";
import { decideRollback } from "./rollback.ts";
import { parseSmokeReport } from "./smoke.ts";

const candidate = "c".repeat(40);
const release = "a".repeat(40);
const versions = { before: { appliedMigrations: ["0001_app_schema.sql"], settingsVersion: 2 } };
const identities = { api: candidate, site: candidate, guest: candidate, workspace: candidate };
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "rollback-contract-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

// Round-trips both records through ticket 14's own writer and parsers, as the gate and smoke jobs hand them over.
test("accepts the gate's predecessor record and smoke's report as ticket 14 writes them", async () => {
  const file = join(directory, "predecessor.json");
  await writeReleasePredecessor(file, {
    schemaVersion: 1,
    candidate,
    recordedAt: "2026-12-26T08:00:00.000Z",
    status: "available",
    release,
  });
  const predecessor = await readReleasePredecessor(file);
  const leaked = { category: "isolation", surface: "guest", method: "GET", path: APP_ROUTES.home };
  const smoke = parseSmokeReport(
    JSON.parse(
      JSON.stringify({
        candidate,
        qualified: false,
        identities,
        findings: [{ ...leaked, expected: 404, observed: 200 }],
      }),
    ),
  );
  const after = versions.before;
  expect(decideRollback({ candidate, smoke, predecessor, versions: { ...versions, after } })).toEqual({
    action: "revert",
    targets: ["site", "workspace", "api"],
    release,
  });
  const passed = parseSmokeReport({ candidate, qualified: true, identities, findings: [] });
  expect(decideRollback({ candidate, smoke: passed, predecessor, versions: { ...versions, after } })).toEqual({
    action: "proceed",
  });
});
