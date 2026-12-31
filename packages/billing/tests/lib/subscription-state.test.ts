import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import {
  addUtcMonths,
  createOperations,
  endExpiredGrace,
  grantCredits,
  readSubscriptionState,
  readWallet,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const openAccount = provisionedAccounts();
const jan10 = new Date("2027-01-10T09:00:00.000Z");
const feb10 = addUtcMonths(jan10, 1);
const mar10 = addUtcMonths(jan10, 2);

type SeedSubInput = {
  orderId: string;
  tenantId: string;
  subId: string;
  payId: string;
  start: Date;
  end: Date;
  status?: "succeeded" | "failed";
  subStatus?: "active" | "on_hold" | "cancelled";
};

function seedDodoSub(dodo: Awaited<ReturnType<typeof startDodo>>, input: SeedSubInput) {
  const metadata = { order_id: input.orderId, tenant_id: input.tenantId };
  const customer = { customer_id: `cus_${input.subId}`, email: "buyer@example.com", name: "Buyer" };
  const [start, end] = [input.start.toISOString(), input.end.toISOString()];
  dodo.records.subscriptions.set(input.subId, {
    subscription_id: input.subId,
    product_id: "starter-1",
    customer,
    status: input.subStatus ?? "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: start,
    next_billing_date: end,
    created_at: start,
    metadata,
  });
  dodo.records.payments.set(input.payId, {
    payment_id: input.payId,
    subscription_id: input.subId,
    product_cart: [{ product_id: "starter-1", quantity: 1 }],
    customer,
    total_amount: 1500,
    tax: 0,
    currency: "USD",
    status: input.status ?? "succeeded",
    created_at: start,
    metadata,
    refunds: [],
    disputes: [],
  });
}

async function setupAccount(requestKey: string, suffix: string) {
  const { tenantId, database } = await openAccount(jan10);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  let current = jan10;
  const clock = { set: (date: Date) => (current = date), now: () => current };
  const ops = createOperations({
    database,
    operationsTenantId,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: clock.now,
  });
  const [row] = await database.withTenant(tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT DO NOTHING",
    );
    return tx.execute(
      `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
          tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
        VALUES (app.current_tenant_id(), $1, 'plan', 'starter', 1, 1500, false, 300, 'starter-1', 1,
          $2::timestamptz, $2::timestamptz + interval '1 hour') RETURNING id`,
      [requestKey, jan10],
    );
  });
  const orderId = String(row?.["id"]);
  const subId = `sub_${suffix}`;
  seedDodoSub(dodo, { orderId, tenantId, subId, payId: `pay_${suffix}1`, start: jan10, end: feb10 });
  await ops.syncPurchase({ kind: "payment", id: `pay_${suffix}1` });
  return { tenantId, database, dodo, clock, ops, orderId, subId };
}

test("during grace no monthly credits arrive, unexpired packs work, and paying restores active", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000401", "g1");
  await ctx.database.withTenant(ctx.tenantId, (tx) =>
    grantCredits(tx, { source: "pack", key: "pack_1", credits: 100, startsAt: jan10, expiresAt: mar10 }, jan10),
  );
  const inGrace = new Date("2027-02-12T09:00:00.000Z");
  ctx.clock.set(inGrace);
  seedDodoSub(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: "pay_g12",
    start: feb10,
    end: mar10,
    status: "failed",
    subStatus: "on_hold",
  });
  await ctx.ops.syncPurchase({ kind: "subscription", id: ctx.subId });
  const graceState = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: 7, now: inGrace }),
  );
  expect(graceState).toMatchObject({ state: "grace", paidAccess: true, renewalStatus: "failed" });
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, inGrace))).available).toBe(100);

  seedDodoSub(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: "pay_g13",
    start: feb10,
    end: mar10,
  });
  await ctx.ops.syncPurchase({ kind: "payment", id: "pay_g13" });
  const restored = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: 7, now: inGrace }),
  );
  expect(restored).toMatchObject({ state: "active", paidAccess: true, renewalStatus: "ok" });
}, 30_000);

test("when grace ends Lectern cancels the subscription in Dodo and allows a fresh plan", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000402", "g2");
  const afterGrace = new Date("2027-02-17T09:00:00.000Z");
  ctx.clock.set(afterGrace);
  const result = await endExpiredGrace(
    { database: ctx.database, dodo: ctx.dodo.options, deadlineMs: 5_000, now: ctx.clock.now },
    ctx.tenantId,
    7,
  );
  expect(result).toEqual({ ended: true });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.status).toBe("cancelled");
  const state = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: 7, now: afterGrace }),
  );
  expect(state).toMatchObject({ state: "ended", paidAccess: false });
  const [live] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.subscriptions WHERE ended_at IS NULL"),
  );
  expect(live?.["n"]).toBe(0);
}, 30_000);

test("sync invokes onAccessEnded inside the transaction and delivers after commit when access ends", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000403", "g3");
  const events: string[] = [];
  const ops = createOperations({
    database: ctx.database,
    operationsTenantId,
    dodo: ctx.dodo.options,
    deadlineMs: 5_000,
    now: () => new Date("2027-02-20T09:00:00.000Z"),
    graceDays: 7,
    onAccessEnded: (_tx, subId) => {
      events.push(`queue:${subId}`);
      return Promise.resolve(true);
    },
    deliverNotices: (tenantId) => {
      events.push(`deliver:${tenantId}`);
      return Promise.resolve();
    },
  });
  await ops.syncPurchase({ kind: "subscription", id: ctx.subId });
  expect(events).toHaveLength(2);
  expect(events[0]).toMatch(/^queue:/u);
  expect(events[1]).toBe(`deliver:${ctx.tenantId}`);
}, 30_000);

test("endExpiredGrace does not end locally when Dodo refuses cancellation", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000404", "g4");
  const afterGrace = new Date("2027-02-17T09:00:00.000Z");
  ctx.clock.set(afterGrace);
  ctx.dodo.records.failures.set(`/subscriptions/${ctx.subId}`, 422);
  const result = await endExpiredGrace(
    { database: ctx.database, dodo: ctx.dodo.options, deadlineMs: 5_000, now: ctx.clock.now },
    ctx.tenantId,
    7,
  );
  expect(result).toEqual({ ended: false });
  const [live] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.subscriptions WHERE ended_at IS NULL"),
  );
  expect(live?.["n"]).toBe(1);
}, 30_000);

test("sync delivers queued accessEnded even when recording an unknown renewal product mismatch", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000405", "g5");
  const afterGrace = new Date("2027-03-20T09:00:00.000Z");
  const sub = ctx.dodo.records.subscriptions.get(ctx.subId);
  if (sub === undefined) throw new Error("Expected seeded subscription");
  ctx.dodo.records.subscriptions.set(ctx.subId, { ...sub, product_id: "mystery-product" });
  seedDodoSub(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: "pay_g52",
    start: feb10,
    end: mar10,
    status: "succeeded",
  });
  const mysteryPay = ctx.dodo.records.payments.get("pay_g52");
  if (mysteryPay === undefined) throw new Error("Expected seeded payment");
  ctx.dodo.records.payments.set("pay_g52", {
    ...mysteryPay,
    product_cart: [{ product_id: "mystery-product", quantity: 1 }],
  });
  const delivered: string[] = [];
  const ops = createOperations({
    database: ctx.database,
    operationsTenantId,
    dodo: ctx.dodo.options,
    deadlineMs: 5_000,
    now: () => afterGrace,
    graceDays: 7,
    onAccessEnded: () => Promise.resolve(true),
    deliverNotices: (tenantId) => {
      delivered.push(tenantId);
      return Promise.resolve();
    },
  });
  const outcome = await ops.syncPurchase({ kind: "payment", id: "pay_g52" });
  expect(outcome).toEqual({ status: "mismatch", kind: "unknown_renewal_product" });
  expect(delivered).toEqual([ctx.tenantId]);
}, 30_000);
