import { tenantIdSchema } from "@acme/ids";
import type { DatabasePool } from "@acme/db";
import { expect, onTestFinished, test } from "vitest";
import {
  createMigratedPgliteDatabase,
  createMigratedPglitePool,
} from "../../tests/fakes/runtime-config-harness.ts";
import { captureOutput, inventoryInputs, targetEnv } from "./staging-fixture.ts";
import { exerciseTenantIsolation, runTenantProof } from "./tenant-proof.ts";

const first = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const second = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000b2");

test("proves tenant row isolation using the restricted role and leaves no synthetic events", async () => {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  onTestFinished(() => database.close());
  const scope = { first, second, runId: "b51ecac2-a890-4f35-9d98-2c8f1eb9ac04" };
  expect(await exerciseTenantIsolation(database, scope)).toEqual({
    ownRows: [1, 1],
    foreignWrites: "refused",
    committedRows: [0, 0],
  });
  expect(await exerciseTenantIsolation(database, scope)).toEqual({
    ownRows: [1, 1],
    foreignWrites: "refused",
    committedRows: [0, 0],
  });
}, 30_000);

const runId = "4f1d2c3b-5a69-4e7f-8a1b-2c3d4e5f6a7b";

test("refuses one tenant ID for both sides of the proof and a run ID that is not a UUID", async () => {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  onTestFinished(() => database.close());
  await expect(exerciseTenantIsolation(database, { first, second: first, runId })).rejects.toThrow(
    "Tenant isolation needs two distinct tenant IDs.",
  );
  await expect(exerciseTenantIsolation(database, { first, second, runId: "run-1" })).rejects.toThrow(
    "Invalid UUID",
  );
}, 30_000);

test("fails the proof when a session that bypasses row-level security writes a foreign tenant row", async () => {
  const database = await createMigratedPgliteDatabase();
  onTestFinished(() => database.close());
  await expect(exerciseTenantIsolation(database, { first, second, runId })).rejects.toThrow(
    "A foreign tenant write was allowed.",
  );
  const rows = await database.withTenant(second, (tx) =>
    tx.execute("SELECT event_id FROM app.webhook_events WHERE provider = $1", [`phase5-${runId}`]),
  );
  expect(rows).toEqual([]);
}, 30_000);

test("fails the proof when a tenant sees a row it did not write in the rehearsal", async () => {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  onTestFinished(() => database.close());
  await database.withTenant(first, (tx) =>
    tx.execute(
      `INSERT INTO app.webhook_events (tenant_id, provider, event_id, payload_hash, event_type, payload, status)
       VALUES ($1, $2, 'earlier', $3, 'rehearsal.ping', '{}'::jsonb, 'accepted')`,
      [first, `phase5-${runId}`, "0".repeat(64)],
    ),
  );
  await expect(exerciseTenantIsolation(database, { first, second, runId })).rejects.toThrow(
    "Tenant isolation rehearsal observed incorrect rows.",
  );
}, 30_000);

const stagingEnv = { APP_ENVIRONMENT: "staging", ...inventoryInputs, ...targetEnv("api") };

async function proofPool(useRuntimeRole: boolean) {
  const pool = await createMigratedPglitePool({ useRuntimeRole });
  const opened: { user: string; maxConnections: number }[] = [];
  let ended = 0;
  const createPool = (settings: { appUrl: string; maxConnections: number }): DatabasePool => {
    opened.push({ user: new URL(settings.appUrl).username, maxConnections: settings.maxConnections });
    const end = async () => {
      ended += 1;
      await pool.end();
    };
    return { ...pool, end };
  };
  return { createPool, opened, ended: () => ended };
}

test("the staging tenant proof runs on one runtime connection and prints the passed result", async () => {
  const { createPool, opened, ended } = await proofPool(true);
  const { out: printed } = captureOutput();
  await runTenantProof(stagingEnv, createPool);
  expect(printed.map((line): unknown => JSON.parse(line))).toEqual([
    { status: "passed", ownRows: [1, 1], foreignWrites: "refused", committedRows: [0, 0] },
  ]);
  expect([opened, ended()]).toEqual([[{ user: "slides_app", maxConnections: 1 }], 1]);
}, 30_000);

test("the staging tenant proof refuses an unrestricted role and any environment but staging", async () => {
  const { createPool, ended } = await proofPool(false);
  const { out: printed } = captureOutput();
  await expect(runTenantProof(stagingEnv, createPool)).rejects.toThrow(
    "Tenant proof requires the restricted runtime role.",
  );
  expect([printed, ended()]).toEqual([[], 1]);
  await expect(runTenantProof({ ...stagingEnv, APP_ENVIRONMENT: "production" }, createPool)).rejects.toMatchObject(
    {
      issues: [{ code: "invalid_value", values: ["staging"] }],
    },
  );
}, 30_000);
