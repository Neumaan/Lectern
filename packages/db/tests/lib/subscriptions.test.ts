import { expect, onTestFinished, test } from "vitest";
import { createMigratedPglitePool } from "../../../../tests/fakes/runtime-config-harness.ts";
import { createDatabase, parseAppDatabaseEnv, provisionAccount } from "../../index.ts";

const now = new Date("2027-01-10T09:00:00.000Z");
const id = (n: number) => `0199f0c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const denied = { code: "42501" };

async function setup() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  onTestFinished(() => pool.end());
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  return async (subject: string) => {
    const { tenantId } = await provisionAccount(pool, { provider: "clerk", subject, settings: {}, now });
    const run = (sql: string, values: unknown[] = []) =>
      database.withTenant(tenantId, (tx) => tx.execute(sql, values));
    await run("INSERT INTO app.billing_accounts (tenant_id) VALUES ($1)", [tenantId]);
    return { tenantId, run, ...writersFor(run, tenantId) };
  };
}

type Run = (sql: string, values?: unknown[]) => Promise<readonly Record<string, unknown>[]>;

/** Writes one paid plan step by step, so that a test can break any single step. */
function writersFor(run: Run, owner: string) {
  const order = (n: number, tenantId = owner) =>
    run(
      `INSERT INTO app.billing_orders (id, tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
        VALUES ($1, $2, $1, 'plan', 'starter', 1, 1500, false, 300, 'pdt', 1, $3::timestamptz, $3::timestamptz + interval '1 hour')`,
      [id(n), tenantId, now],
    );
  const payment = (key: string, n: number, tenantId = owner) =>
    run(
      `INSERT INTO app.payments (tenant_id, dodo_payment_id, order_id, total_cents, tax_cents, currency, status,
          charged_at) VALUES ($1, $2, $3, 1500, 0, 'USD', 'succeeded', $4)`,
      [tenantId, key, id(n), now],
    );
  const subscription = (n: number, tenantId = owner) =>
    run(
      `INSERT INTO app.subscriptions (id, tenant_id, order_id, dodo_subscription_id, dodo_status,
          cancel_at_period_end, created_at) VALUES ($1, $2, $1, $3, 'active', false, $4)`,
      [id(n), tenantId, `sub_${n}`, now],
    );
  const term = (n: number, key: string, [from, to]: [string, string], tenantId = owner) =>
    run(
      `INSERT INTO app.subscription_terms (tenant_id, subscription_id, dodo_payment_id, plan_key, interval_months,
          usd_cents, tax_included, monthly_credits, dodo_product_id, settings_version, starts_at, ends_at, created_at)
        VALUES ($1, $2, $3, 'starter', 1, 1500, false, 300, 'pdt', 1, $4, $5, $6)`,
      [tenantId, id(n), key, from, to, now],
    );
  return { order, payment, subscription, term };
}

test("an account has one live subscription, and the terms of a subscription never overlap", async () => {
  const account = await (await setup())("user_terms");
  for (const n of [1, 2]) await account.order(n);
  await account.subscription(1);
  await expect(account.subscription(2)).rejects.toMatchObject({ code: "23505" });
  await account.run("UPDATE app.subscriptions SET ended_at = $1", [now]);
  await account.subscription(2);

  for (const key of ["pay_1", "pay_2", "pay_3"]) await account.payment(key, 1);
  await account.term(1, "pay_1", ["2027-01-10", "2027-02-10"]);
  await expect(account.term(1, "pay_2", ["2027-02-09", "2027-03-09"])).rejects.toMatchObject({ code: "23P01" });
  await expect(account.term(1, "pay_1", ["2027-02-10", "2027-03-10"])).rejects.toMatchObject({ code: "23505" });
  await account.term(1, "pay_2", ["2027-02-10", "2027-03-10"]);
  await account.term(2, "pay_3", ["2027-01-20", "2027-02-20"]);
}, 30_000);

test("the application role reaches only its own purchases and cannot rewrite what was agreed", async () => {
  const open = await setup();
  const [owner, other] = [await open("user_owner"), await open("user_other")];
  await owner.order(1);
  await owner.payment("pay_1", 1);
  await owner.subscription(1);
  await owner.term(1, "pay_1", ["2027-01-10", "2027-02-10"]);
  for (const table of ["payments", "subscriptions", "subscription_terms"]) {
    expect(await other.run(`SELECT 1 FROM app.${table}`)).toEqual([]);
    await expect(owner.run(`DELETE FROM app.${table}`)).rejects.toMatchObject(denied);
  }
  expect(await other.run("UPDATE app.payments SET status = 'failed' RETURNING status")).toEqual([]);
  expect(await other.run("UPDATE app.subscriptions SET dodo_status = 'x' RETURNING id")).toEqual([]);
  await expect(other.payment("pay_2", 1, owner.tenantId)).rejects.toMatchObject(denied);
  await expect(other.subscription(1, owner.tenantId)).rejects.toMatchObject(denied);
  await expect(other.payment("pay_2", 1)).rejects.toMatchObject({ code: "23503" });
  for (const sql of [
    "UPDATE app.payments SET order_id = order_id",
    "UPDATE app.subscriptions SET dodo_subscription_id = 'x'",
    "UPDATE app.subscription_terms SET monthly_credits = 9999",
    "UPDATE app.billing_mismatches SET kind = 'x'",
    "DELETE FROM app.billing_mismatches",
  ]) {
    await expect(owner.run(sql)).rejects.toMatchObject(denied);
  }
}, 30_000);

test("a mismatch is stored once per tenant, kind and Dodo reference", async () => {
  const open = await setup();
  const [operations, other] = [await open("user_operations"), await open("user_bystander")];
  const insert = (account: typeof other, kind: string) =>
    account.run(
      "INSERT INTO app.billing_mismatches (tenant_id, kind, dodo_reference, found_at) VALUES ($1, $2, 'sub_1', $3)",
      [operations.tenantId, kind, now],
    );
  await insert(operations, "second_subscription");
  await insert(operations, "unknown_purchase");
  await expect(insert(operations, "unknown_purchase")).rejects.toMatchObject({ code: "23505" });
  await expect(insert(other, "another")).rejects.toMatchObject(denied);
  expect(await other.run("SELECT 1 FROM app.billing_mismatches")).toEqual([]);
}, 30_000);
