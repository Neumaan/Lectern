import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import {
  addUtcMonths,
  createCustomer,
  createOperations,
  readSubscriptionState,
  readWallet,
  type PlanCatalog,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const openAccount = provisionedAccounts();
const jan10 = new Date("2027-01-10T09:00:00.000Z");
const feb10 = addUtcMonths(jan10, 1);
const mar10 = addUtcMonths(jan10, 2);
const jan10NextYear = addUtcMonths(jan10, 12);

const key = (n: number) => `0199f0c0-0000-4000-9000-${String(n).padStart(12, "0")}`;

const catalog: PlanCatalog = {
  version: 1,
  newSalesAllowed: true,
  graceDays: 7,
  plans: [
    {
      key: "starter",
      label: "Starter",
      visible: true,
      order: 1,
      monthlyCredits: 300,
      prices: [
        { intervalMonths: 1, usdCents: 1500, taxIncluded: false, dodoProductId: "starter-1" },
        { intervalMonths: 12, usdCents: 14_400, taxIncluded: false, dodoProductId: "starter-12" },
      ],
    },
  ],
};

type SeedDodoInput = {
  orderId: string;
  tenantId: string;
  subId: string;
  payId: string;
  productId: string;
  amount: number;
  end: Date;
};

function seedDodoRecords(dodo: Awaited<ReturnType<typeof startDodo>>, input: SeedDodoInput) {
  const metadata = { order_id: input.orderId, tenant_id: input.tenantId };
  const customer = { customer_id: `cus_${input.subId}`, email: "buyer@example.com", name: "Buyer" };
  const [start, end] = [jan10.toISOString(), input.end.toISOString()];
  dodo.records.subscriptions.set(input.subId, {
    subscription_id: input.subId,
    product_id: input.productId,
    customer,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: start,
    next_billing_date: end,
    created_at: start,
    metadata,
  });
  dodo.records.payments.set(input.payId, {
    payment_id: input.payId,
    subscription_id: input.subId,
    product_cart: [{ product_id: input.productId, quantity: 1 }],
    customer,
    total_amount: input.amount,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    created_at: start,
    metadata,
    refunds: [],
    disputes: [],
  });
}

async function seedOrder(
  database: Awaited<ReturnType<typeof openAccount>>["database"],
  tenantId: Awaited<ReturnType<typeof openAccount>>["tenantId"],
  order: { requestKey: string; intervalMonths: 1 | 12; amount: number; productId: string },
) {
  const [row] = await database.withTenant(tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT DO NOTHING",
    );
    return tx.execute(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
        VALUES (app.current_tenant_id(), $1, 'plan', 'starter', $2, $3, false, 300, $4, 1,
          $5::timestamptz, $5::timestamptz + interval '1 hour') RETURNING id`,
      [order.requestKey, order.intervalMonths, order.amount, order.productId, jan10],
    );
  });
  return String(row?.["id"]);
}

type SubSetup = { requestKey: string; suffix: string; intervalMonths?: 1 | 12; deadlineMs?: number };

async function setupSubscriber(opts: SubSetup) {
  const intervalMonths = opts.intervalMonths ?? 1;
  const [productId, amount, end] =
    intervalMonths === 12 ? ["starter-12", 14_400, jan10NextYear] : ["starter-1", 1500, feb10];
  const { tenantId, database } = await openAccount(jan10);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  let current = jan10;
  const clock = { set: (date: Date) => (current = date), now: () => current };
  const dodoOptions = {
    ...dodo.options,
    deadlineMs: opts.deadlineMs ?? 5_000,
    baseBackoffMs: 5,
    maxBackoffMs: 10,
  };
  const ops = createOperations({
    database,
    operationsTenantId,
    dodo: dodoOptions,
    deadlineMs: 5_000,
    now: clock.now,
    graceDays: 7,
  });
  const selling = { dodo: dodoOptions, returnUrl: "https://app.example.test/app/billing", sessionMinutes: 60 };
  const customer = createCustomer({ database, now: clock.now, catalog: () => Promise.resolve(catalog), selling });
  const orderId = await seedOrder(database, tenantId, {
    requestKey: opts.requestKey,
    intervalMonths,
    amount,
    productId,
  });
  const [subId, payId] = [`sub_${opts.suffix}`, `pay_${opts.suffix}`];
  seedDodoRecords(dodo, { orderId, tenantId, subId, payId, productId, amount, end });
  await ops.syncPurchase({ kind: "payment", id: payId });
  return { tenantId, database, dodo, clock, customer, ops, subId };
}

test("cancelling stops renewal in Dodo while keeping paid access, and undo restores it before period end", async () => {
  const ctx = await setupSubscriber({ requestKey: key(1), suffix: "cu1" });
  const cancelled = await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(101) });
  expect(cancelled).toEqual({ status: "ok", state: "ending", periodEnd: feb10.toISOString() });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(true);
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) => readSubscriptionState(tx, { graceDays: 7, now: jan10 })),
  ).toMatchObject({ state: "ending", paidAccess: true, renewalStatus: "cancelled" });

  // Repeating cancel is idempotent and ends in the same state.
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(101) })).toEqual(cancelled);
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(102) })).toEqual(cancelled);

  // Undo before the period ends restores renewal.
  const restored = await ctx.customer.undoCancellation(ctx.tenantId, { requestKey: key(103) });
  expect(restored).toEqual({ status: "ok", state: "active", periodEnd: feb10.toISOString() });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(false);
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) => readSubscriptionState(tx, { graceDays: 7, now: jan10 })),
  ).toMatchObject({ state: "active", paidAccess: true, renewalStatus: "ok" });

  // Repeating undo is idempotent.
  expect(await ctx.customer.undoCancellation(ctx.tenantId, { requestKey: key(103) })).toEqual(restored);
}, 30_000);

test("undo after the paid period ends is refused and cancel without a live plan is refused", async () => {
  const ctx = await setupSubscriber({ requestKey: key(2), suffix: "cu2" });
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(201) })).toEqual({
    status: "ok",
    state: "ending",
    periodEnd: feb10.toISOString(),
  });
  ctx.clock.set(feb10);
  const readsBefore = ctx.dodo.records.reads.length;
  expect(await ctx.customer.undoCancellation(ctx.tenantId, { requestKey: key(202) })).toEqual({
    status: "refused",
    reason: "period_ended",
  });
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(203) })).toEqual({
    status: "refused",
    reason: "period_ended",
  });
  expect(ctx.dodo.records.reads.length).toBe(readsBefore);
  expect(await ctx.customer.overview(ctx.tenantId)).toMatchObject({
    salesOpen: true,
    subscription: { state: "ended" },
  });
}, 30_000);

test("an ending annual plan still grants its monthly credits when the next credit month arrives", async () => {
  const ctx = await setupSubscriber({ requestKey: key(3), suffix: "cu3", intervalMonths: 12 });
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(301) })).toEqual({
    status: "ok",
    state: "ending",
    periodEnd: jan10NextYear.toISOString(),
  });

  ctx.clock.set(feb10);
  const febWallet = await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, feb10));
  expect(febWallet.available).toBe(300);

  ctx.clock.set(mar10);
  const marWallet = await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, mar10));
  expect(marWallet.available).toBe(300);
}, 30_000);

test("a Dodo timeout leaves local state unchanged until a retry confirms cancellation", async () => {
  const ctx = await setupSubscriber({ requestKey: key(4), suffix: "cu4", deadlineMs: 120 });
  const release = ctx.dodo.records.pause(`/subscriptions/${ctx.subId}`);
  await expect(ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(401) })).rejects.toThrow();
  release();
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) => readSubscriptionState(tx, { graceDays: 7, now: jan10 })),
  ).toMatchObject({ state: "active", renewalStatus: "ok" });

  // Retry with the same key succeeds and brings local state into sync with Dodo.
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(401) })).toEqual({
    status: "ok",
    state: "ending",
    periodEnd: feb10.toISOString(),
  });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(true);
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) => readSubscriptionState(tx, { graceDays: 7, now: jan10 })),
  ).toMatchObject({ state: "ending", renewalStatus: "cancelled" });
}, 30_000);

test("cancelling one account cannot affect another account's subscription", async () => {
  const first = await setupSubscriber({ requestKey: key(5), suffix: "cu5a" });
  const second = await setupSubscriber({ requestKey: key(6), suffix: "cu5b" });
  expect(await first.customer.cancelSubscription(first.tenantId, { requestKey: key(501) })).toEqual({
    status: "ok",
    state: "ending",
    periodEnd: feb10.toISOString(),
  });
  expect(second.dodo.records.subscriptions.get(second.subId)?.cancel_at_next_billing_date).toBe(false);
  expect(
    await second.database.withTenant(second.tenantId, (tx) =>
      readSubscriptionState(tx, { graceDays: 7, now: jan10 }),
    ),
  ).toMatchObject({ state: "active", renewalStatus: "ok" });
}, 30_000);
