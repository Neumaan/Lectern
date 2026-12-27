import { tenantIdSchema, userIdSchema, uuidv7Schema } from "@acme/ids";
import { expect, test } from "vitest";
import { createPglitePoolHarness } from "../../../../tests/fakes/pglite-pool.ts";
import {
  createDatabase,
  loadMigrations,
  runMigrations,
  StaleWriteFailure,
  UnknownCommitOutcomeFailure,
  updateVersionedRow,
  type DatabaseClient,
  type DatabasePool,
  type DatabaseSettings,
  type MigrationExecutor,
} from "../../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000021");
const tenantB = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000022");
const ownerA = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000023");

const settings: DatabaseSettings = {
  profile: "local",
  appUrl: "postgresql://slides_app:local-app-password@127.0.0.1:5432/slides_local",
  migrationUrl: "postgresql://slides_migrator:local-migrator-password@127.0.0.1:5432/slides_local",
  connectTimeoutMs: 3_000,
  idleTimeoutMs: 10_000,
  statementTimeoutMs: 5_000,
  maxConnections: 4,
  migrationLock: { key: 8_421_513, timeoutMs: 2_000, retryMs: 50 },
};

async function migratedHarness() {
  const harness = createPglitePoolHarness();
  const executor: MigrationExecutor = {
    logger: { error: () => undefined },
    async inTransaction(sql, values, followUp) {
      await harness.pool.query("BEGIN");
      try {
        await harness.query(sql, values);
        if (followUp !== undefined) await harness.query(followUp.sql, followUp.values);
        await harness.pool.query("COMMIT");
      } catch (error) {
        await harness.pool.query("ROLLBACK");
        throw error;
      }
    },
    async outsideTransaction(sql) {
      await harness.pool.query(sql);
    },
    query: <T extends Record<string, unknown>>(sql: string, values?: readonly unknown[]) =>
      harness.query<T>(sql, values),
    close: () => harness.close(),
  };
  const migrations = await loadMigrations(["packages/db/migrations", "packages/db/tests/fixtures/migrations"]);
  await runMigrations(
    executor,
    migrations.filter((migration) => !migration.concurrently),
    settings.migrationLock,
  );
  return { harness, database: createDatabase(settings, harness.pool) };
}

async function seedFixture(harness: ReturnType<typeof createPglitePoolHarness>) {
  await harness.query("INSERT INTO app.tenant (id, owner_id) VALUES ($1, $2)", [tenantA, ownerA]);
  const rows = await harness.query<{ id: string }>(
    "INSERT INTO app.tenant_fixture (tenant_id, content) VALUES ($1, 'initial') RETURNING id",
    [tenantA],
  );
  const id = rows[0]?.id;
  if (id === undefined) throw new Error("Fixture insert did not return an ID");
  return id;
}

test("returns database-generated UUIDv7 IDs and isolates tenant context across pooled reuse", async () => {
  const { harness, database } = await migratedHarness();
  try {
    await harness.query("INSERT INTO app.tenant (id, owner_id) VALUES ($1, $2), ($3, $2)", [
      tenantA,
      ownerA,
      tenantB,
    ]);
    const created = await database.withTenant(tenantA, async (tx) => {
      const rows = await tx.execute<{ id: string; tenant_id: string; version: number }>(
        "INSERT INTO app.tenant_fixture (tenant_id, content) VALUES ($1, 'first') RETURNING id, tenant_id, version",
        [tenantA],
      );
      return { row: rows[0], context: await tx.currentTenantId() };
    });
    expect(created.context).toBe(tenantA);
    expect(uuidv7Schema.safeParse(created.row?.id).success).toBe(true);
    expect(created.row).toMatchObject({ tenant_id: tenantA, version: 1 });

    await expect(
      database.withTenant(tenantA, async (tx) => {
        await tx.execute("UPDATE app.tenant_fixture SET content = 'rollback' WHERE id = $1", [created.row?.id]);
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
    const after = await database.withTenant(tenantB, async (tx) => ({
      context: await tx.currentTenantId(),
      rows: await tx.execute<{ content: string }>("SELECT content FROM app.tenant_fixture"),
    }));
    expect(after).toEqual({ context: tenantB, rows: [{ content: "first" }] });
  } finally {
    await database.close();
  }
}, 30_000);

test("rejects a stale versioned update while applying the winning content", async () => {
  const { harness, database } = await migratedHarness();
  try {
    const id = await seedFixture(harness);
    const attempt = (value: string) =>
      database.withTenant(tenantA, async (tx) => {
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
    const results = await Promise.allSettled([attempt("alpha"), attempt("beta")]);
    const winners = results.filter((result) => result.status === "fulfilled");
    const losers = results.filter((result) => result.status === "rejected");
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    expect(losers[0]?.reason).toBeInstanceOf(StaleWriteFailure);
    const saved = await harness.query<{ content: string; version: number }>(
      "SELECT content, version FROM app.tenant_fixture WHERE id = $1",
      [id],
    );
    expect(saved).toEqual([{ content: winners[0]?.value.value, version: 2 }]);
  } finally {
    await database.close();
  }
}, 30_000);

test("retries one transient suspend error including 57P03 and rejects ambiguous write outcomes", async () => {
  let readinessCalls = 0;
  const destroyed: (boolean | Error | undefined)[] = [];
  const pool: DatabasePool = {
    connect() {
      const client: DatabaseClient = {
        query(sql) {
          if (sql.includes("UPDATE") || sql === "COMMIT") {
            return Promise.reject(Object.assign(new Error("connection lost"), { code: "08006" }));
          }
          return Promise.resolve({ rows: [] });
        },
        release(destroy) {
          destroyed.push(destroy);
        },
      };
      return Promise.resolve(client);
    },
    query() {
      readinessCalls += 1;
      if (readinessCalls === 1) {
        return Promise.reject(Object.assign(new Error("cannot connect now"), { code: "57P03" }));
      }
      return Promise.resolve({ rows: [] });
    },
    end: () => Promise.resolve(),
  };
  const database = createDatabase(settings, pool);
  expect(await database.checkReadiness()).toEqual({ status: "ready" });
  expect(readinessCalls).toBe(2);
  await expect(
    database.withTenant(tenantA, (tx) => tx.execute("UPDATE app.tenant_fixture SET content = 'x'")),
  ).rejects.toBeInstanceOf(UnknownCommitOutcomeFailure);
  await expect(database.withTenant(tenantA, () => Promise.resolve("ok"))).rejects.toBeInstanceOf(
    UnknownCommitOutcomeFailure,
  );
  expect(destroyed).toEqual([true, true]);
  await database.close();
});
