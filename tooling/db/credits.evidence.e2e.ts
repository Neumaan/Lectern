import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import {
  createWork,
  grantCredits,
  readWallet,
  reversePayment,
  type HoldResult,
  type NewGrant,
} from "@acme/billing";
import {
  createDatabase,
  createPgMigrationExecutor,
  createPgPool,
  loadWorkspaceMigrations,
  provisionAccount,
  resetDevelopmentDatabase,
  runMigrations,
} from "@acme/db";
import type { TenantId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import * as fc from "fast-check";
import { disposableSettings } from "./disposable-postgres.ts";

const settings = { ...disposableSettings(process.env), maxConnections: 8 };
const now = new Date("2026-12-01T09:30:00.000Z");
const nextMonth = new Date("2027-01-01T09:30:00.000Z");
const rules = {
  version: 1,
  providerCostMicrosPerCredit: 10_000,
  minimumChargeCredits: 1,
  estimateMarginPercent: 0,
  unknownCostHoldHours: 24,
};
const only = [{ step: "only", costMicros: 30_000 }];

const pool = createPgPool(settings);
const database = createDatabase(settings, pool);

before(async () => {
  const executor = createPgMigrationExecutor(settings);
  await resetDevelopmentDatabase(executor, settings.migrationUrl, "local");
  await runMigrations(executor, await loadWorkspaceMigrations("local"), settings.migrationLock);
  await executor.close();
});
after(() => pool.end());

const openTenant = async (subject: string) =>
  (await provisionAccount(pool, { provider: "clerk", subject, settings: {}, now })).tenantId;

const work = createWork({
  database,
  logger: createLogger(),
  now: () => now,
  rules: () => Promise.resolve(rules),
  paidAccess: () => Promise.resolve(true),
});

const grant = (tenantId: TenantId, key: string, credits: number) => {
  const batch: NewGrant = { source: "pack", key, credits, startsAt: now, expiresAt: nextMonth, paymentId: key };
  return database.withTenant(tenantId, (tx) => grantCredits(tx, batch, now));
};

const holdCredits = (tenantId: TenantId, key: string, credits: number) =>
  work.hold(tenantId, {
    key,
    steps: [{ key: "only", expectedCostMicros: credits * rules.providerCostMicrosPerCredit }],
    approvedCredits: credits,
  });

const wallet = (tenantId: TenantId) => database.withTenant(tenantId, (tx) => readWallet(tx, now));

const unbalanced = (tenantId: TenantId) =>
  database.withTenant(tenantId, (tx) =>
    tx.execute(`SELECT batch.id FROM app.credit_grants AS batch
      JOIN app.credit_entries AS entry ON entry.grant_id = batch.id
      GROUP BY batch.id, batch.remaining HAVING batch.remaining <> sum(entry.amount)`),
  );

const heldBy = (results: readonly HoldResult[]) =>
  results.reduce((sum, result) => sum + (result.status === "held" ? result.hold.amount : 0), 0);

void test("parallel holds never exceed the balance and refuse only what does not fit", async () => {
  const credits = fc.integer({ min: 1, max: 60 });
  const batches = fc.array(credits, { minLength: 1, maxLength: 4 });
  const requests = fc.array(credits, { minLength: 2, maxLength: 12 });
  await fc.assert(
    fc.property(fc.uuid(), batches, requests, async (subject, granted, wanted) => {
      const tenantId = await openTenant(subject);
      await Promise.all(granted.map((amount, index) => grant(tenantId, `pack-${index}`, amount)));
      const total = granted.reduce((sum, amount) => sum + amount, 0);
      const results = await Promise.all(
        wanted.map((amount, index) => holdCredits(tenantId, `action-${index}`, amount)),
      );
      const held = heldBy(results);
      const left = await wallet(tenantId);
      assert.ok(held <= total);
      assert.deepEqual([left.available, left.held], [total - held, held]);
      for (const result of results) {
        if (result.status === "refused") assert.ok(result.needed > left.available);
      }
      assert.deepEqual(await unbalanced(tenantId), []);
    }),
    { numRuns: 40, seed: 20261230 },
  );
});

void test("racing repeats of one grant, hold and settlement each count once", async () => {
  const tenantId = await openTenant("user_races");
  const race = <T>(run: () => Promise<T>) => Promise.all(Array.from({ length: 8 }, run));
  const grants = await race(() => grant(tenantId, "payment-1", 100));
  assert.equal(grants.filter(Boolean).length, 1);
  const holds = await race(() => holdCredits(tenantId, "deck", 40));
  assert.equal(new Set(holds.map((result) => JSON.stringify(result))).size, 1);
  await race(() => work.startStep(tenantId, "deck", "only"));
  const settled = await race(() => work.settle(tenantId, "deck", { result: "completed", usage: only }));
  assert.deepEqual(new Set(settled.map((hold) => hold.charge)), new Set([3]));
  assert.equal((await wallet(tenantId)).available, 97);
  const kinds = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT kind, amount::int FROM app.credit_entries ORDER BY id"),
  );
  assert.deepEqual(kinds, [
    { kind: "grant", amount: 100 },
    { kind: "hold", amount: -40 },
    { kind: "release", amount: 40 },
    { kind: "charge", amount: -3 },
  ]);
});

void test("the application role keeps two tenants' credits apart and the ledger append-only", async () => {
  const roles = await pool.query(
    "SELECT current_user AS role, current_setting('server_version_num')::int / 10000 AS major",
  );
  assert.deepEqual(roles.rows, [{ role: "slides_app", major: 18 }]);
  const first = await openTenant("user_credits_a");
  const second = await openTenant("user_credits_b");
  await Promise.all([grant(first, "pay_1", 100), grant(second, "pay_1", 30)]);
  await Promise.all([holdCredits(first, "deck", 40), holdCredits(second, "deck", 10)]);
  await database.withTenant(second, (tx) => reversePayment(tx, "pay_1", now));
  const [mine, other] = [await wallet(first), await wallet(second)];
  assert.deepEqual([mine.available, mine.held, other.available, other.held], [60, 40, 0, 10]);

  for (const table of ["billing_accounts", "credit_grants", "credit_holds", "credit_entries"]) {
    const foreign = await database.withTenant(second, (tx) =>
      tx.execute(`SELECT 1 FROM app.${table} WHERE tenant_id = $1`, [first]),
    );
    assert.deepEqual(foreign, []);
    assert.deepEqual((await pool.query(`SELECT 1 FROM app.${table}`)).rows, []);
  }
  for (const sql of [
    "UPDATE app.credit_entries SET amount = 1",
    "DELETE FROM app.credit_entries",
    "UPDATE app.credit_grants SET amount = 1000",
    `INSERT INTO app.billing_accounts (tenant_id) VALUES ('${first}')`,
  ]) {
    await assert.rejects(
      database.withTenant(second, (tx) => tx.execute(sql)),
      { code: "42501" },
    );
  }
});
