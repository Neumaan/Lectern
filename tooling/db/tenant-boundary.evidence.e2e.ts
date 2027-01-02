import assert from "node:assert/strict";
import { test } from "node:test";
import { tenantIdSchema, userIdSchema, uuidv7Schema, type TenantId } from "@acme/ids";
import {
  createDatabase,
  createPgMigrationExecutor,
  createPgPool,
  loadWorkspaceMigrations,
  resetDevelopmentDatabase,
  runMigrations,
  StaleWriteFailure,
  updateVersionedRow,
  type DatabaseSettings,
  type MigrationExecutor,
} from "@acme/db";
import { disposableSettings } from "./disposable-postgres.ts";

function requireSettings(): DatabaseSettings {
  return {
    ...disposableSettings(process.env),
    maxConnections: 2,
  };
}

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000101");
const tenantB = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000102");
const ownerA = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000103");
const fixtureIdA = "0199f0c0-0000-7000-8000-000000000104";
const fixtureIdB = "0199f0c0-0000-7000-8000-000000000105";
const raceFixtureId = "0199f0c0-0000-7000-8000-000000000106";

async function freshDatabase(settings: DatabaseSettings) {
  const executor = createPgMigrationExecutor(settings);
  await resetDevelopmentDatabase(executor, settings.migrationUrl, "local");
  const result = await runMigrations(executor, await loadWorkspaceMigrations("local"), settings.migrationLock);
  return { executor, result };
}

async function seedTenants(executor: MigrationExecutor) {
  for (const tenantId of [tenantA, tenantB]) {
    await executor.inTransaction("SELECT set_config('app.tenant_id', $1, true)", [tenantId], {
      sql: "INSERT INTO app.tenant (id, owner_id) VALUES ($1, $2)",
      values: [tenantId, ownerA],
    });
  }
}

async function seedFixture(executor: MigrationExecutor, tenantId: TenantId, content: string, id?: string) {
  await executor.inTransaction("SELECT set_config('app.tenant_id', $1, true)", [tenantId], {
    sql:
      id === undefined
        ? "INSERT INTO app.tenant_fixture (tenant_id, content) VALUES ($1, $2)"
        : "INSERT INTO app.tenant_fixture (id, tenant_id, content) VALUES ($1, $2, $3)",
    values: id === undefined ? [tenantId, content] : [id, tenantId, content],
  });
}

async function seedTwoFixtures(executor: MigrationExecutor) {
  await seedTenants(executor);
  await seedFixture(executor, tenantA, "a", fixtureIdA);
  await seedFixture(executor, tenantB, "b", fixtureIdB);
}

async function verifyPoolContextCleared(pool: ReturnType<typeof createPgPool>, label: string) {
  const raw = await pool.connect();
  try {
    const res = await raw.query<{ tenant: string | null }>(
      "SELECT current_setting('app.tenant_id', true) AS tenant",
    );
    assert.ok(res.rows[0]?.tenant === null || res.rows[0]?.tenant === "", `Expected empty context after ${label}`);
  } finally {
    raw.release();
  }
}

async function raceVersionedUpdate(database: ReturnType<typeof createDatabase>, id: string) {
  let entered = 0;
  let releaseBoth: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    releaseBoth = resolve;
  });
  const attempt = (value: string) =>
    database.withTenant(tenantA, async (tx) => {
      entered += 1;
      if (entered === 2) releaseBoth();
      await gate;
      const updated = await updateVersionedRow(tx, {
        table: "app.tenant_fixture",
        tenantId: tenantA,
        id,
        expectedVersion: 1,
        column: "content",
        value,
      });
      return { value, version: updated.version };
    });
  return Promise.allSettled([attempt("alpha"), attempt("beta")]);
}

const expectedFreshMigrations = [
  "0001_app_schema.sql",
  "0002_runtime_settings.sql",
  "0002_tenant_fixture.sql",
  "0003_tenant_fixture_index.concurrent.sql",
  "0003_webhook_events.sql",
  "0004_accounts.sql",
  "0005_staff_grants.sql",
  "0006_account_preferences.sql",
  "0007_clerk_account_status.sql",
  "0008_account_preferences_locale.sql",
  "0009_account_preferences_instructions.sql",
  "0010_account_profile_display_name.sql",
  "0011_account_profiles.sql",
  "0012_credit_ledger.sql",
  "0013_email_messages.sql",
  "0014_billing_orders.sql",
  "0015_subscriptions.sql",
  "0016_plan_changes.sql",
  "0017_billing_runs.sql",
  "0018_billing_report.sql",
  "0019_validate_billing_report.sql",
];

void test("fresh install, rerun survival and database-generated UUIDv7 as the application role", async () => {
  const settings = requireSettings();
  const { executor, result } = await freshDatabase(settings);
  const database = createDatabase(settings);
  try {
    assert.deepEqual(result.applied, expectedFreshMigrations);
    assert.deepEqual(result.concurrent, ["0003_tenant_fixture_index.concurrent.sql"]);
    await seedTenants(executor);
    const created = await database.withTenant(tenantA, async (tx) => {
      const rows = await tx.execute<{ id: string; tenant_id: string }>(
        "INSERT INTO app.tenant_fixture (tenant_id, content) VALUES ($1, 'first') RETURNING id, tenant_id",
        [tenantA],
      );
      return rows[0];
    });
    assert.equal(uuidv7Schema.safeParse(created?.id).success, true);
    assert.equal(created?.tenant_id, tenantA);
    const rerun = await runMigrations(executor, await loadWorkspaceMigrations("local"), settings.migrationLock);
    assert.deepEqual(rerun.applied, []);
    const surviving = await database.withTenant(tenantA, (tx) =>
      tx.execute<{ content: string }>("SELECT content FROM app.tenant_fixture WHERE id = $1", [created?.id]),
    );
    assert.deepEqual(surviving, [{ content: "first" }]);
    const indexes = await executor.query<{ indexname: string }>(
      "SELECT indexname FROM pg_indexes WHERE indexname = 'tenant_fixture_tenant_version_idx'",
    );
    assert.deepEqual(indexes, [{ indexname: "tenant_fixture_tenant_version_idx" }]);
  } finally {
    await database.close();
    await executor.close();
  }
});

async function assertRoleAndDdlBoundaries(
  crossTenant: (sql: string, values: readonly unknown[]) => Promise<readonly Record<string, unknown>[]>,
  executor: MigrationExecutor,
) {
  const roleRows = await executor.query<{ rolbypassrls: boolean }>(
    "SELECT rolbypassrls FROM pg_roles WHERE rolname = 'slides_app'",
  );
  assert.deepEqual(roleRows, [{ rolbypassrls: false }]);
  await assert.rejects(() => crossTenant("SELECT name FROM app.schema_migrations", []));
  await assert.rejects(() => crossTenant("CREATE TABLE app.forbidden (id int)", []));
  await assert.rejects(() => crossTenant("ALTER TABLE app.tenant_fixture DISABLE ROW LEVEL SECURITY", []));
}

void test("the limited application role cannot read, write, delete or link another tenant's records", async () => {
  const settings = requireSettings();
  const { executor } = await freshDatabase(settings);
  const database = createDatabase({ ...settings, maxConnections: 1 });
  try {
    await seedTwoFixtures(executor);
    const visible = await database.withTenant(tenantA, (tx) =>
      tx.execute<{ content: string }>("SELECT content FROM app.tenant_fixture"),
    );
    assert.deepEqual(visible, [{ content: "a" }]);
    const crossTenant = (sql: string, values: readonly unknown[]) =>
      database.withTenant(tenantA, (tx) => tx.execute(sql, values));
    await assert.rejects(() =>
      crossTenant("INSERT INTO app.tenant_fixture (tenant_id, content) VALUES ($1, 'forbidden')", [tenantB]),
    );
    assert.deepEqual(
      await crossTenant("UPDATE app.tenant_fixture SET content = 'changed' WHERE tenant_id = $1 RETURNING id", [
        tenantB,
      ]),
      [],
    );
    assert.deepEqual(
      await crossTenant("DELETE FROM app.tenant_fixture WHERE tenant_id = $1 RETURNING id", [tenantB]),
      [],
    );
    await assert.rejects(() =>
      crossTenant("INSERT INTO app.tenant_fixture_child (tenant_id, fixture_id) VALUES ($1, $2)", [
        tenantA,
        fixtureIdB,
      ]),
    );
    await assertRoleAndDdlBoundaries(crossTenant, executor);
  } finally {
    await database.close();
    await executor.close();
  }
});

async function assertMissingContextDenied(direct: ReturnType<typeof createPgPool>) {
  const rawDirect = await direct.connect();
  try {
    assert.deepEqual(
      (await rawDirect.query<{ count: string }>("SELECT count(*)::text AS count FROM app.tenant_fixture")).rows,
      [{ count: "0" }],
    );
    await assert.rejects(() =>
      rawDirect.query("INSERT INTO app.tenant_fixture (tenant_id, content) VALUES ($1, 'denied')", [tenantA]),
    );
    assert.deepEqual(
      (await rawDirect.query("UPDATE app.tenant_fixture SET content = 'denied' RETURNING id")).rows,
      [],
    );
    assert.deepEqual((await rawDirect.query("DELETE FROM app.tenant_fixture RETURNING id")).rows, []);
  } finally {
    rawDirect.release();
  }
}

void test("missing context is denied and pooled connections carry no tenant context between requests", async () => {
  const settings = requireSettings();
  const { executor } = await freshDatabase(settings);
  const pool = createPgPool({ ...settings, maxConnections: 1 });
  const direct = createPgPool({ ...settings, maxConnections: 1 });
  const database = createDatabase({ ...settings, maxConnections: 1 }, pool);
  try {
    await seedTenants(executor);
    await seedFixture(executor, tenantA, "a");
    await assertMissingContextDenied(direct);
    assert.equal(await database.withTenant(tenantA, (tx) => tx.currentTenantId()), tenantA);
    await verifyPoolContextCleared(pool, "commit");
    await assert.rejects(() =>
      database.withTenant(tenantB, async (tx) => {
        await tx.execute("SELECT 1");
        throw new Error("rollback");
      }),
    );
    await verifyPoolContextCleared(pool, "rollback");
  } finally {
    await database.close();
    await direct.end();
    await executor.close();
  }
});

void test("racing two writes applies one winner matching the saved content and rejects the stale version", async () => {
  const settings = requireSettings();
  const { executor } = await freshDatabase(settings);
  const database = createDatabase({ ...settings, maxConnections: 2 });
  try {
    await seedTenants(executor);
    await seedFixture(executor, tenantA, "initial", raceFixtureId);
    const results = await raceVersionedUpdate(database, raceFixtureId);
    const winners = results.filter((result) => result.status === "fulfilled");
    const losers = results.filter((result) => result.status === "rejected");
    assert.equal(winners.length, 1);
    assert.equal(losers.length, 1);
    assert.equal(winners[0]?.value.version, 2);
    assert.ok(losers[0]?.reason instanceof StaleWriteFailure);
    const saved = await database.withTenant(tenantA, (tx) =>
      tx.execute<{ content: string; version: string }>(
        "SELECT content, version::text AS version FROM app.tenant_fixture WHERE id = $1",
        [raceFixtureId],
      ),
    );
    assert.deepEqual(saved, [{ content: winners[0]?.value.value, version: "2" }]);
  } finally {
    await database.close();
    await executor.close();
  }
});
