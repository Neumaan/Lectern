import { createHash, randomUUID, randomUUIDv7 } from "node:crypto";
import { parseStagingInventory } from "@acme/config";
import {
  createDatabase,
  createPgPool,
  inspectRuntimeRole,
  parseAppDatabaseEnv,
  type AppDatabaseSettings,
  type Database,
  type DatabasePool,
  type TenantTransaction,
} from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { z } from "zod";

type Scope = { first: TenantId; second: TenantId; runId: string };
const rolledBack = new Error("Roll back successful tenant isolation rehearsal.");
const eventType = "rehearsal.ping";
const payload = "{}";
const hash = createHash("sha256").update(payload).digest("hex");
const insert = `INSERT INTO app.webhook_events
  (tenant_id, provider, event_id, payload_hash, event_type, payload, status)
  VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'accepted')`;

const rows = (tx: TenantTransaction, provider: string) =>
  tx.execute<{ event_id: string }>("SELECT event_id FROM app.webhook_events WHERE provider = $1", [provider]);

const insertEvent = (tx: TenantTransaction, tenant: TenantId, provider: string, label: string) =>
  tx.execute(insert, [tenant, provider, label, hash, eventType, payload]);

async function proveForeignWrite(database: Database, { first, second }: Scope, provider: string) {
  await database
    .withTenant(first, async (tx) => {
      await insertEvent(tx, second, provider, "foreign");
      throw new Error("A foreign tenant write was allowed.");
    })
    .catch((error: unknown) => {
      if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "42501") throw error;
    });
}

async function proveVisibleRows(database: Database, { first, second }: Scope, provider: string) {
  let counts: number[] = [];
  await database
    .withTenant(first, async (tx) => {
      await insertEvent(tx, first, provider, "first");
      await tx.execute("SELECT set_config('app.tenant_id', $1, true)", [second]);
      await insertEvent(tx, second, provider, "second");
      const secondRows = await rows(tx, provider);
      await tx.execute("SELECT set_config('app.tenant_id', $1, true)", [first]);
      const firstRows = await rows(tx, provider);
      if (
        firstRows.length !== 1 ||
        firstRows[0]?.event_id !== "first" ||
        secondRows.length !== 1 ||
        secondRows[0]?.event_id !== "second"
      ) {
        throw new Error("Tenant isolation rehearsal observed incorrect rows.");
      }
      counts = [firstRows.length, secondRows.length];
      throw rolledBack;
    })
    .catch((error: unknown) => {
      if (error !== rolledBack) throw error;
    });
  return counts;
}

/** All synthetic writes are in transactions that roll back, including when isolation is broken. */
export async function exerciseTenantIsolation(database: Database, scope: Scope) {
  if (scope.first === scope.second) throw new Error("Tenant isolation needs two distinct tenant IDs.");
  const provider = `phase5-${z.uuid().parse(scope.runId)}`;
  await proveForeignWrite(database, scope, provider);
  const ownRows = await proveVisibleRows(database, scope, provider);
  const committedRows = [];
  for (const tenant of [scope.first, scope.second]) {
    committedRows.push((await database.withTenant(tenant, (tx) => rows(tx, provider))).length);
  }
  if (committedRows.some((count) => count !== 0)) throw new Error("Synthetic events remained after rollback.");
  return { ownRows, foreignWrites: "refused", committedRows };
}

/** Proves tenant isolation on the staging database through the restricted runtime role and prints the result. */
export async function runTenantProof(
  env: NodeJS.ProcessEnv,
  createPool: (settings: AppDatabaseSettings) => DatabasePool = createPgPool,
) {
  z.literal("staging").parse(env["APP_ENVIRONMENT"]);
  const inventory = parseStagingInventory(env);
  const settings = parseAppDatabaseEnv({ ...env, ...inventory.targets.api.env }, "production");
  const pool = createPool({ ...settings, maxConnections: 1 });
  const database = createDatabase(settings, pool);
  try {
    const role = await inspectRuntimeRole(pool);
    if (!role.restricted) throw new Error("Tenant proof requires the restricted runtime role.");
    const result = await exerciseTenantIsolation(database, {
      first: tenantIdSchema.parse(randomUUIDv7()),
      second: tenantIdSchema.parse(randomUUIDv7()),
      runId: randomUUID(),
    });
    process.stdout.write(`${JSON.stringify({ status: "passed", ...result })}\n`);
  } finally {
    await database.close();
  }
}

if (import.meta.main) {
  try {
    await runTenantProof(process.env);
  } catch {
    process.stderr.write(
      "Staging tenant proof failed. Check the staging inventory, restricted runtime role and transaction outcome.\n",
    );
    process.exitCode = 1;
  }
}
