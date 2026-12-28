import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDatabase,
  createPgMigrationExecutor,
  createPgPool,
  loadWorkspaceMigrations,
  parseDatabaseEnv,
  provisionAccount,
  resetDevelopmentDatabase,
  resolveAccount,
  runMigrations,
  type DatabasePool,
  type MigrationExecutor,
} from "@acme/db";
import * as fc from "fast-check";

const settings = { ...parseDatabaseEnv(process.env, "local"), maxConnections: 8 };
const now = new Date("2026-12-01T09:30:00.000Z");
const provision = (pool: DatabasePool, subject: string) =>
  provisionAccount(pool, { provider: "clerk", subject, settings: { termsVersion: "2027-01" }, now });

async function withFreshAccounts(work: (pool: DatabasePool, executor: MigrationExecutor) => Promise<void>) {
  const executor = createPgMigrationExecutor(settings);
  const pool = createPgPool(settings);
  try {
    await resetDevelopmentDatabase(executor, settings.migrationUrl, "local");
    await runMigrations(executor, await loadWorkspaceMigrations("local"), settings.migrationLock);
    await work(pool, executor);
  } finally {
    await pool.end();
    await executor.close();
  }
}

/** Counts every account row as the migration role, which owns the tables. */
const countAll = (executor: MigrationExecutor) =>
  executor.query(`SELECT (SELECT count(*)::int FROM app.users) AS users,
    (SELECT count(*)::int FROM app.tenants) AS tenants, (SELECT count(*)::int FROM app.identity_links) AS links`);

void test("concurrent first provisioning as the application role creates one user, tenant and link", async () => {
  await withFreshAccounts(async (pool, executor) => {
    let accounts = 0;
    await fc.assert(
      fc.property(fc.uuid(), fc.integer({ min: 2, max: 8 }), async (key, racers) => {
        const subject = `user_${key}`;
        const results = await Promise.all(Array.from({ length: racers }, () => provision(pool, subject)));
        accounts += 1;
        assert.equal(new Set(results.map((account) => `${account.userId}/${account.tenantId}`)).size, 1);
        assert.deepEqual(await resolveAccount(pool, { provider: "clerk", subject }), results[0]);
        assert.deepEqual(await countAll(executor), [{ users: accounts, tenants: accounts, links: accounts }]);
      }),
      { numRuns: 20, seed: 20261228 },
    );
  });
});

void test("the application role cannot read the mapping or another tenant's account rows", async () => {
  await withFreshAccounts(async (pool) => {
    const first = await provision(pool, "user_first");
    const second = await provision(pool, "user_second");
    const database = createDatabase(settings, pool);
    const seen = await database.withTenant(first.tenantId, async (tx) => ({
      tenants: await tx.execute("SELECT id FROM app.tenants"),
      users: await tx.execute("SELECT id, status, terms_version FROM app.users"),
      other: await tx.execute("SELECT id FROM app.users WHERE id = $1", [second.userId]),
    }));
    assert.deepEqual(seen, {
      tenants: [{ id: first.tenantId }],
      users: [{ id: first.userId, status: "active", terms_version: "2027-01" }],
      other: [],
    });
    for (const sql of [
      "SELECT subject FROM app.identity_links",
      "INSERT INTO app.identity_links (provider, subject, user_id) SELECT 'clerk', 'user_forged', id FROM app.users",
      "UPDATE app.users SET status = 'disabled'",
      "DELETE FROM app.tenants",
    ]) {
      await assert.rejects(() => pool.query(sql), { code: "42501" });
    }
    assert.deepEqual((await pool.query("SELECT id FROM app.tenants")).rows, []);
  });
});
