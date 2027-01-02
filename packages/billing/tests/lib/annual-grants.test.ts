import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { addUtcMonths, createOperations, readHistory, readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const openAccount = provisionedAccounts();

function seedDodoAnnual(
  dodo: Awaited<ReturnType<typeof startDodo>>,
  input: { anchor: Date; orderId: string; tenantId: string; suffix: string },
) {
  const { anchor, orderId, tenantId, suffix } = input;
  const metadata = { order_id: orderId, tenant_id: tenantId };
  const customer = { customer_id: `cus_${suffix}`, email: "buyer@example.com", name: "Buyer" };
  const [start, end] = [anchor.toISOString(), addUtcMonths(anchor, 12).toISOString()];
  dodo.records.subscriptions.set(`sub_${suffix}`, {
    subscription_id: `sub_${suffix}`,
    product_id: "starter-12",
    customer,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: start,
    next_billing_date: end,
    created_at: start,
    metadata,
  });
  dodo.records.payments.set(`pay_${suffix}`, {
    payment_id: `pay_${suffix}`,
    subscription_id: `sub_${suffix}`,
    product_cart: [{ product_id: "starter-12", quantity: 1 }],
    customer,
    total_amount: 14400,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    created_at: start,
    metadata,
    refunds: [],
    disputes: [],
  });
}

async function seedAnnual(anchor: Date, requestKey: string, suffix: string) {
  const { tenantId, database } = await openAccount(anchor);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  const ops = createOperations({
    database,
    operationsTenantId,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: () => anchor,
  });
  const [row] = await database.withTenant(tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT DO NOTHING",
    );
    return tx.execute(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
        VALUES (app.current_tenant_id(), $1, 'plan', 'starter', 12, 14400, false, 300, 'starter-12', 1,
          $2::timestamptz, $2::timestamptz + interval '1 hour') RETURNING id`,
      [requestKey, anchor],
    );
  });
  seedDodoAnnual(dodo, { anchor, orderId: String(row?.["id"]), tenantId, suffix });
  await ops.syncPurchase({ kind: "payment", id: `pay_${suffix}` });
  return { tenantId, database };
}

test("annual plan grants each month on wallet read, clamps leap-year dates, and skips missed months", async () => {
  const jan31 = new Date("2028-01-31T10:00:00.000Z");
  const { tenantId, database } = await seedAnnual(jan31, "0199f0c0-0000-7000-8000-000000000303", "a");

  // Jump straight to month 2 (skipping Feb 29, 2028) — missed month must not be granted late.
  for (let month = 2; month < 12; month += 1) {
    const wallet = await database.withTenant(tenantId, (tx) => readWallet(tx, addUtcMonths(jan31, month)));
    expect(wallet.available).toBe(300);
  }
  const history = await database.withTenant(tenantId, (tx) => readHistory(tx, { limit: 50 }));
  expect(history.entries.filter((entry) => entry.kind === "grant")).toHaveLength(11);
}, 30_000);

test("concurrent wallet reads at the start of an annual credit month grant credits once", async () => {
  const jan31 = new Date("2027-01-31T10:00:00.000Z");
  const feb28 = addUtcMonths(jan31, 1);
  const { tenantId, database } = await seedAnnual(jan31, "0199f0c0-0000-7000-8000-000000000304", "c");

  const [first, second] = await Promise.all([
    database.withTenant(tenantId, (tx) => readWallet(tx, feb28)),
    database.withTenant(tenantId, (tx) => readWallet(tx, feb28)),
  ]);
  expect([first.available, second.available]).toEqual([300, 300]);
  const [count] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.credit_grants"),
  );
  expect(count?.["n"]).toBe(2);
}, 30_000);

test("annual plan stops granting after a lost dispute and freezes new grants during an open dispute", async () => {
  const jan31 = new Date("2027-01-31T10:00:00.000Z");
  const feb28 = addUtcMonths(jan31, 1);
  const mar31 = addUtcMonths(jan31, 2);
  const { tenantId, database } = await seedAnnual(jan31, "0199f0c0-0000-7000-8000-000000000307", "d");

  await database.withTenant(tenantId, (tx) =>
    tx.execute("UPDATE app.payments SET dispute_status = 'dispute_opened' WHERE dodo_payment_id = 'pay_d'"),
  );
  await database.withTenant(tenantId, (tx) =>
    tx.execute("UPDATE app.credit_grants SET frozen_at = $1 WHERE dodo_payment_id = 'pay_d'", [feb28]),
  );
  const openWallet = await database.withTenant(tenantId, (tx) => readWallet(tx, feb28));
  expect(openWallet.available).toBe(0);
  expect(openWallet.batches.every((batch) => batch.frozen)).toBe(true);

  await database.withTenant(tenantId, (tx) =>
    tx.execute("UPDATE app.payments SET dispute_status = 'dispute_lost' WHERE dodo_payment_id = 'pay_d'"),
  );
  const lostWallet = await database.withTenant(tenantId, (tx) => readWallet(tx, mar31));
  expect(lostWallet.available).toBe(0);
  expect(lostWallet.batches).toEqual([]);
}, 30_000);
