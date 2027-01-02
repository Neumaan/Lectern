import type { Database } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import {
  createCustomer,
  createOperations,
  createWork,
  readSubscriptionState,
  readWallet,
  type PlanCatalog,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000002");
const baseTime = new Date("2027-01-10T09:00:00.000Z");
const dayMs = 86_400_000;
const key = (n: number) => `0199f0c0-0000-4000-8000-${String(n).padStart(12, "0")}`;
const openAccount = provisionedAccounts();
const pack = {
  key: "small",
  label: "100 credits",
  visible: true,
  order: 1,
  credits: 100,
  usdCents: 600,
  taxIncluded: false,
  validDays: 365,
  dodoProductId: "small",
};
const catalogOf = (newSalesAllowed = true): PlanCatalog => ({
  version: 7,
  newSalesAllowed,
  graceDays: 7,
  plans: [
    {
      key: "starter",
      label: "Starter",
      visible: true,
      order: 1,
      monthlyCredits: 300,
      prices: [{ intervalMonths: 1, usdCents: 1_500, taxIncluded: false, dodoProductId: "starter-1" }],
    },
  ],
  packs: [
    pack,
    { ...pack, key: "hidden", label: "Hidden pack", visible: false, order: 2, dodoProductId: "medium" },
    { ...pack, key: "unlinked", label: "Unlinked pack", order: 3, credits: 1_500, dodoProductId: undefined },
  ],
});

async function seedPlan(
  database: Database,
  tenantId: TenantId,
  { start, end, suffix }: { start: Date; end: Date; suffix: string },
) {
  const orderId = key(Number(suffix.replaceAll(/\D/gu, "")) || 900);
  await database.withTenant(tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT (tenant_id) DO NOTHING",
    );
    await tx.execute(
      `INSERT INTO app.billing_orders (id, tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, status, created_at, expires_at, settled_at)
        VALUES ($1, app.current_tenant_id(), $1, 'plan', 'starter', 1, 1500, false, 300, 'starter-1', 7,
          'paid', $2::timestamptz, $2::timestamptz + interval '1 hour', $2::timestamptz)
        ON CONFLICT (tenant_id, id) DO NOTHING`,
      [orderId, start],
    );
    await tx.execute(
      `INSERT INTO app.payments (tenant_id, dodo_payment_id, order_id, dodo_subscription_id, total_cents,
          tax_cents, currency, status, charged_at)
        VALUES (app.current_tenant_id(), $1, $2, $3, 1500, 0, 'USD', 'succeeded', $4)
        ON CONFLICT (dodo_payment_id) DO NOTHING`,
      [`pay_${suffix}`, orderId, `sub_${suffix}`, start],
    );
    const [sub] = await tx.execute(
      `INSERT INTO app.subscriptions (tenant_id, order_id, dodo_subscription_id, dodo_status,
          cancel_at_period_end, created_at)
        VALUES (app.current_tenant_id(), $1, $2, 'active', false, $3) RETURNING id`,
      [orderId, `sub_${suffix}`, start],
    );
    await tx.execute(
      `INSERT INTO app.subscription_terms (tenant_id, subscription_id, dodo_payment_id, plan_key,
          interval_months, usd_cents, tax_included, monthly_credits, dodo_product_id, settings_version,
          starts_at, ends_at, created_at)
        VALUES (app.current_tenant_id(), $1, $2, 'starter', 1, 1500, false, 300, 'starter-1', 7, $3, $4, $3)`,
      [sub?.["id"], `pay_${suffix}`, start, end],
    );
  });
}

function makeWork(database: Database, now: () => Date) {
  return createWork({
    database,
    logger: { warn: () => undefined },
    now,
    rules: () =>
      Promise.resolve({
        providerCostMicrosPerCredit: 10_000,
        minimumChargeCredits: 1,
        estimateMarginPercent: 25,
        unknownCostHoldHours: 24,
        version: 7,
      }),
    paidAccess: async (tx, at) => (await readSubscriptionState(tx, { graceDays: 7, now: at })).paidAccess,
  });
}

function seedPackPayment(
  dodo: Awaited<ReturnType<typeof startDodo>>,
  input: { paymentId: string; orderId: string; tenantId: TenantId; chargedAt: Date },
) {
  dodo.records.payments.set(input.paymentId, {
    payment_id: input.paymentId,
    subscription_id: null,
    product_cart: [{ product_id: "small", quantity: 1 }],
    customer: { customer_id: "cus_1", email: "buyer@example.com", name: "Buyer" },
    total_amount: 600,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    created_at: input.chargedAt.toISOString(),
    metadata: { order_id: input.orderId, tenant_id: input.tenantId },
    refunds: [],
    disputes: [],
  });
}

async function setup() {
  const { tenantId, database } = await openAccount(baseTime);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  dodo.checkout.ids.label = tenantId.slice(-8);
  dodo.checkout.clock.now = baseTime;
  const now = () => dodo.checkout.clock.now;
  const state = { catalog: catalogOf(true) };
  const customer = createCustomer({
    database,
    now,
    catalog: () => Promise.resolve(state.catalog),
    selling: {
      dodo: { ...dodo.options, deadlineMs: 5_000, baseBackoffMs: 5, maxBackoffMs: 10 },
      sessionMinutes: 60,
      returnUrl: "https://app.example.test/app/billing",
    },
  });
  const ops = createOperations({
    database,
    operationsTenantId,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now,
    graceDays: 7,
  });
  const seedActivePlan = (start: Date, end: Date, suffix: string) =>
    seedPlan(database, tenantId, { start, end, suffix });
  return { tenantId, database, dodo, state, customer, ops, work: makeWork(database, now), seedActivePlan };
}

test("buying a pack is refused without paid access or while sales are switched off", async () => {
  const { tenantId, database, dodo, state, customer } = await setup();
  const address = "buyer@example.com";
  expect(await customer.startPackCheckout(tenantId, { requestKey: key(1), packKey: "small", address })).toEqual({
    status: "refused",
    reason: "paid_access_required",
  });
  state.catalog = catalogOf(false);
  expect(await customer.startPackCheckout(tenantId, { requestKey: key(2), packKey: "small", address })).toEqual({
    status: "refused",
    reason: "sales_closed",
  });
  expect(await database.withTenant(tenantId, (tx) => tx.execute("SELECT id FROM app.billing_orders"))).toEqual([]);
  expect(dodo.checkout.changes).toEqual([]);
});

test("visible packs omit product IDs and hidden or unlinked packs cannot be bought", async () => {
  const { tenantId, customer, seedActivePlan } = await setup();
  await seedActivePlan(baseTime, new Date(baseTime.getTime() + 30 * dayMs), "10");
  const overview = await customer.overview(tenantId);
  expect(overview.packs).toMatchObject([
    { key: "small", credits: 100, usdCents: 600, validDays: 365, forSale: true },
    { key: "unlinked", credits: 1_500, forSale: false },
  ]);
  for (const packKey of ["hidden", "unlinked", "missing"]) {
    const choice = { requestKey: key(10 + packKey.length), packKey, address: "buyer@example.com" };
    expect(await customer.startPackCheckout(tenantId, choice)).toEqual({
      status: "refused",
      reason: "not_for_sale",
    });
  }
});

test("confirmed pack payment grants once with expiry counted from purchase date", async () => {
  const { tenantId, database, dodo, customer, ops, seedActivePlan } = await setup();
  const planEnd = new Date(baseTime.getTime() + 30 * dayMs);
  await seedActivePlan(baseTime, planEnd, "20");
  const opened = await customer.startPackCheckout(tenantId, {
    requestKey: key(21),
    packKey: "small",
    address: "buyer@example.com",
  });
  expect(opened).toMatchObject({ status: "open" });
  const [order] = await database.withTenant(tenantId, (tx) =>
    tx.execute(
      "SELECT id, kind, interval_months, valid_days::int, credits::int FROM app.billing_orders WHERE kind = 'pack'",
    ),
  );
  expect(order).toMatchObject({ kind: "pack", interval_months: null, valid_days: 365, credits: 100 });
  const chargedAt = new Date("2027-01-15T12:00:00.000Z");
  dodo.checkout.clock.now = chargedAt;
  seedPackPayment(dodo, { paymentId: "pay_pack_1", orderId: String(order?.["id"]), tenantId, chargedAt });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_pack_1" })).toEqual({ status: "synced" });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_pack_1" })).toEqual({ status: "synced" });
  const expectedExpiry = new Date(chargedAt.getTime() + 365 * dayMs);
  const wallet = await database.withTenant(tenantId, (tx) => readWallet(tx, new Date(planEnd.getTime() + dayMs)));
  expect(wallet.available).toBe(100);
  expect(wallet.batches).toEqual([
    expect.objectContaining({ source: "pack", credits: 100, remaining: 100, expiresAt: expectedExpiry }),
  ]);
});

test("late pack payment grants unusable credits whose expiry runs until resubscribing", async () => {
  const { tenantId, database, dodo, customer, ops, work, seedActivePlan } = await setup();
  const planEnd = new Date("2027-01-20T09:00:00.000Z");
  await seedActivePlan(baseTime, planEnd, "30");
  await customer.startPackCheckout(tenantId, {
    requestKey: key(31),
    packKey: "small",
    address: "buyer@example.com",
  });
  const [order] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT id FROM app.billing_orders WHERE kind = 'pack'"),
  );
  const afterEnd = new Date(planEnd.getTime() + 8 * dayMs);
  dodo.checkout.clock.now = afterEnd;
  seedPackPayment(dodo, {
    paymentId: "pay_pack_late",
    orderId: String(order?.["id"]),
    tenantId,
    chargedAt: afterEnd,
  });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_pack_late" })).toEqual({ status: "synced" });
  expect((await customer.overview(tenantId)).credits).toEqual({ available: 100, usable: false });
  const action = { steps: [{ key: "s1", expectedCostMicros: 10_000 }], approvedCredits: 2 };
  const refused = await work.hold(tenantId, { key: "act-ended", ...action });
  expect(refused).toMatchObject({ status: "refused", reason: "paid_access_required", available: 100 });
  const resubStart = new Date(afterEnd.getTime() + 10 * dayMs);
  dodo.checkout.clock.now = resubStart;
  await database.withTenant(tenantId, (tx) =>
    tx.execute(
      "UPDATE app.subscriptions SET dodo_status = 'cancelled', ended_at = $1 WHERE tenant_id = app.current_tenant_id() AND ended_at IS NULL",
      [afterEnd],
    ),
  );
  await seedActivePlan(resubStart, new Date(resubStart.getTime() + 30 * dayMs), "32");
  expect((await customer.overview(tenantId)).credits).toEqual({ available: 100, usable: true });
  expect((await work.hold(tenantId, { key: "act-resub", ...action })).status).toBe("held");
  dodo.checkout.clock.now = new Date(afterEnd.getTime() + 365 * dayMs);
  const expired = await database.withTenant(tenantId, (tx) => readWallet(tx, dodo.checkout.clock.now));
  expect(expired.available).toBe(0);
});

test("another account cannot read a pack order under the application role", async () => {
  const first = await setup();
  const second = await openAccount(baseTime);
  await first.seedActivePlan(baseTime, new Date(baseTime.getTime() + 30 * dayMs), "40");
  await first.customer.startPackCheckout(first.tenantId, {
    requestKey: key(41),
    packKey: "small",
    address: "buyer@example.com",
  });
  const foreignOrders = await second.database.withTenant(second.tenantId, (tx) =>
    tx.execute("SELECT id FROM app.billing_orders WHERE kind = 'pack'"),
  );
  expect(foreignOrders).toEqual([]);
});

test("retrying an open pack checkout with the same requestKey returns the existing session after access ends", async () => {
  const { tenantId, database, dodo, customer, seedActivePlan } = await setup();
  const planEnd = new Date(baseTime.getTime() + 30 * dayMs);
  await seedActivePlan(baseTime, planEnd, "50");
  const request = { requestKey: key(51), packKey: "small", address: "buyer@example.com" };
  const first = await customer.startPackCheckout(tenantId, request);
  expect(first.status).toBe("open");
  const endedAt = new Date(planEnd.getTime() + 1_000);
  await database.withTenant(tenantId, (tx) =>
    tx.execute(
      "UPDATE app.subscriptions SET dodo_status = 'cancelled', ended_at = $1 WHERE tenant_id = app.current_tenant_id() AND ended_at IS NULL",
      [endedAt],
    ),
  );
  dodo.checkout.clock.now = new Date(baseTime.getTime() + 5 * 60_000);
  const retried = await customer.startPackCheckout(tenantId, request);
  expect(retried).toEqual(first);
});
