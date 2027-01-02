import { expect, test } from "vitest";
import { readWallet } from "../../index.ts";
import { seedPendingChangeTx } from "../billing-test-seed.ts";
import { putDodoPayment } from "../dodo-records-fixture.ts";
import { baseTime, defaultOpsTenantId, seedPurchase, setupSyncEnv } from "./sync-fixture.ts";

test("unpaid checkout does not block the first paid checkout as second_subscription", async () => {
  const { tenantId, database, dodo, ops, seedOrder } = await setupSyncEnv();
  const order1 = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000501", 300);
  const order2 = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000502", 300);
  seedPurchase(dodo, { orderId: order1, tenantId, subId: "sub_unpaid_1", payId: "pay_unpaid_1" });
  const unpaidPay = dodo.records.payments.get("pay_unpaid_1");
  const unpaidSub = dodo.records.subscriptions.get("sub_unpaid_1");
  if (unpaidPay === undefined || unpaidSub === undefined) throw new Error("Expected unpaid records");
  dodo.records.payments.set("pay_unpaid_1", { ...unpaidPay, status: "failed" });
  dodo.records.subscriptions.set("sub_unpaid_1", { ...unpaidSub, status: "pending" });
  seedPurchase(dodo, { orderId: order2, tenantId, subId: "sub_paid_1", payId: "pay_paid_1" });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_unpaid_1" })).toEqual({ status: "synced" });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_paid_1" })).toEqual({ status: "synced" });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(300);
  const mismatches = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute("SELECT kind, dodo_reference FROM app.billing_mismatches WHERE account_tenant_id = $1", [tenantId]),
  );
  expect(mismatches).toEqual([]);
  const subs = await database.withTenant(tenantId, (tx) =>
    tx.execute(
      "SELECT dodo_subscription_id, (ended_at IS NOT NULL) AS ended FROM app.subscriptions ORDER BY dodo_subscription_id",
    ),
  );
  expect(subs).toEqual([
    { dodo_subscription_id: "sub_paid_1", ended: false },
    { dodo_subscription_id: "sub_unpaid_1", ended: true },
  ]);
}, 30_000);

type SyncCtx = Awaited<ReturnType<typeof setupSyncEnv>>;

function updateDodoSubAndPutPayment(
  ctx: SyncCtx,
  input: {
    subId: string;
    productId: string;
    paymentId: string;
    orderId: string;
    amount: number;
    start: Date;
    end: Date;
  },
) {
  const existingSub = ctx.dodo.records.subscriptions.get(input.subId);
  if (existingSub === undefined) throw new Error(`Expected ${input.subId}`);
  ctx.dodo.records.subscriptions.set(input.subId, {
    ...existingSub,
    product_id: input.productId,
    previous_billing_date: input.start.toISOString(),
    next_billing_date: input.end.toISOString(),
  });
  putDodoPayment(ctx.dodo, {
    paymentId: input.paymentId,
    subscriptionId: input.subId,
    productId: input.productId,
    customer: existingSub.customer,
    amount: input.amount,
    createdAt: input.start,
    metadata: { order_id: input.orderId, tenant_id: ctx.tenantId },
  });
}

async function seedPending3dsRow(ctx: SyncCtx, upgradeOrder: string, upgradeAt: Date) {
  await ctx.database.withTenant(ctx.tenantId, async (tx) => {
    const [subRow] = await tx.execute("SELECT id FROM app.subscriptions WHERE dodo_subscription_id = 'sub_3ds'");
    await seedPendingChangeTx(tx, {
      subscriptionId: String(subRow?.["id"]),
      orderId: upgradeOrder,
      kind: "upgrade",
      planKey: "plus",
      intervalMonths: 1,
      usdCents: 2900,
      monthlyCredits: 750,
      productId: "plus-1",
      settingsVersion: 1,
      effectiveAt: upgradeAt,
      status: "requires_action",
      requestKey: "0199f0c0-0000-7000-8000-000000000513",
      actionUrl: "https://test.checkout.dodopayments.com/3ds",
      dodoPaymentId: "pay_3ds_up",
      at: upgradeAt,
    });
  });
}

async function seedAndSync3dsUpgrade(ctx: SyncCtx, upgradeAt: Date, upgradeEnd: Date) {
  const starterOrder = await ctx.seedOrder(ctx.tenantId, "0199f0c0-0000-7000-8000-000000000511", {
    kind: "plan",
    offerKey: "starter",
    intervalMonths: 1,
    usdCents: 1500,
    credits: 200,
    productId: "starter-1",
    createdAt: baseTime,
  });
  seedPurchase(ctx.dodo, {
    orderId: starterOrder,
    tenantId: ctx.tenantId,
    subId: "sub_3ds",
    payId: "pay_starter_3ds",
  });
  expect(await ctx.ops.syncPurchase({ kind: "payment", id: "pay_starter_3ds" })).toEqual({ status: "synced" });
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(200);
  ctx.clock.set(upgradeAt);
  const upgradeOrder = await ctx.seedOrder(ctx.tenantId, "0199f0c0-0000-7000-8000-000000000512", {
    kind: "upgrade",
    offerKey: "plus",
    intervalMonths: 1,
    usdCents: 2900,
    credits: 750,
    productId: "plus-1",
    createdAt: upgradeAt,
  });
  await seedPending3dsRow(ctx, upgradeOrder, upgradeAt);
  updateDodoSubAndPutPayment(ctx, {
    subId: "sub_3ds",
    productId: "plus-1",
    paymentId: "pay_3ds_up",
    orderId: upgradeOrder,
    amount: 2900,
    start: upgradeAt,
    end: upgradeEnd,
  });
  return upgradeOrder;
}

test("paid 3DS upgrade sync applies the new plan and credits once (Starter 200 to Plus 950)", async () => {
  const ctx = await setupSyncEnv();
  const upgradeAt = new Date("2027-01-15T09:00:00.000Z");
  const upgradeEnd = new Date("2027-02-15T09:00:00.000Z");
  const upgradeOrder = await seedAndSync3dsUpgrade(ctx, upgradeAt, upgradeEnd);
  expect(await ctx.ops.syncPurchase({ kind: "payment", id: "pay_3ds_up" })).toEqual({ status: "synced" });
  expect(await ctx.ops.syncPurchase({ kind: "payment", id: "pay_3ds_up" })).toEqual({ status: "synced" });
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, upgradeAt))).available).toBe(950);
  const [orderRow, pendingRows, terms] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    Promise.all([
      tx.execute("SELECT status FROM app.billing_orders WHERE id = $1", [upgradeOrder]),
      tx.execute("SELECT id FROM app.pending_plan_changes WHERE order_id = $1", [upgradeOrder]),
      tx.execute(
        "SELECT plan_key, monthly_credits::int AS credits, ends_at FROM app.subscription_terms ORDER BY ends_at ASC",
      ),
    ]),
  );
  expect([orderRow[0], pendingRows]).toEqual([{ status: "paid" }, []]);
  expect(terms).toEqual([
    { plan_key: "starter", credits: 200, ends_at: upgradeAt },
    { plan_key: "plus", credits: 750, ends_at: upgradeEnd },
  ]);
}, 30_000);

test("out-of-order read for an unrelated payment is not rejected as stale while older read for the same payment is", async () => {
  const { tenantId, database, dodo, clock, ops, seedOrder } = await setupSyncEnv();
  const orderA = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000521", 300);
  const orderB = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000522", {
    kind: "pack",
    offerKey: "small",
    validDays: 365,
    usdCents: 600,
    credits: 100,
    productId: "pack-small",
  });
  seedPurchase(dodo, { orderId: orderA, tenantId, subId: "sub_ooo_a", payId: "pay_ooo_a" });
  putDodoPayment(dodo, {
    paymentId: "pay_ooo_b",
    subscriptionId: null,
    customer: { customer_id: "cus_ooo_b", email: "buyer@example.com", name: "Buyer" },
    amount: 600,
    createdAt: baseTime,
    metadata: { order_id: orderB, tenant_id: tenantId },
  });
  clock.set(new Date("2027-01-10T09:00:05.000Z"));
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_ooo_b" })).toEqual({ status: "synced" });
  clock.set(new Date("2027-01-10T09:00:02.000Z"));
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_ooo_a" })).toEqual({ status: "synced" });
  clock.set(new Date("2027-01-10T09:00:03.000Z"));
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_ooo_b" })).toEqual({ status: "stale" });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(400);
  const [account] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT last_read_started_at FROM app.billing_accounts"),
  );
  expect(account).toEqual({ last_read_started_at: new Date("2027-01-10T09:00:05.000Z") });
}, 30_000);

async function seedPendingRenewalRow(ctx: SyncCtx, renewalStart: Date) {
  await ctx.database.withTenant(ctx.tenantId, async (tx) => {
    const [subRow] = await tx.execute("SELECT id FROM app.subscriptions WHERE dodo_subscription_id = 'sub_ren'");
    await seedPendingChangeTx(tx, {
      subscriptionId: String(subRow?.["id"]),
      kind: "renewal",
      planKey: "lite",
      intervalMonths: 1,
      usdCents: 900,
      taxIncluded: true,
      monthlyCredits: 150,
      productId: "lite-1",
      settingsVersion: 2,
      effectiveAt: renewalStart,
      status: "pending",
      requestKey: "0199f0c0-0000-7000-8000-000000000532",
      at: baseTime,
    });
  });
}

async function assertRenewalSyncOutcome(ctx: SyncCtx, renewalStart: Date) {
  const [renewalTerm, pendingRows, mismatches] = await Promise.all([
    ctx.database.withTenant(ctx.tenantId, (tx) =>
      tx.execute(
        `SELECT plan_key, usd_cents::int AS usd_cents, tax_included, monthly_credits::int AS credits, dodo_product_id, settings_version::int AS settings_version FROM app.subscription_terms WHERE dodo_payment_id = 'pay_ren_2'`,
      ),
    ),
    ctx.database.withTenant(ctx.tenantId, (tx) => tx.execute("SELECT id FROM app.pending_plan_changes")),
    ctx.database.withTenant(defaultOpsTenantId, (tx) =>
      tx.execute("SELECT kind FROM app.billing_mismatches WHERE account_tenant_id = $1", [ctx.tenantId]),
    ),
  ]);
  expect(renewalTerm).toEqual([
    {
      plan_key: "lite",
      usd_cents: 900,
      tax_included: true,
      credits: 150,
      dodo_product_id: "lite-1",
      settings_version: 2,
    },
  ]);
  expect([pendingRows, mismatches]).toEqual([[], []]);
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, renewalStart))).available).toBe(150);
}

test("renewal sync picks up pending renewal change terms and consumes the pending row", async () => {
  const ctx = await setupSyncEnv();
  const orderId = await ctx.seedOrder(ctx.tenantId, "0199f0c0-0000-7000-8000-000000000531", 300);
  seedPurchase(ctx.dodo, { orderId, tenantId: ctx.tenantId, subId: "sub_ren", payId: "pay_ren_1" });
  expect(await ctx.ops.syncPurchase({ kind: "payment", id: "pay_ren_1" })).toEqual({ status: "synced" });
  const renewalStart = new Date("2027-02-10T09:00:00.000Z");
  await seedPendingRenewalRow(ctx, renewalStart);
  updateDodoSubAndPutPayment(ctx, {
    subId: "sub_ren",
    productId: "lite-1",
    paymentId: "pay_ren_2",
    orderId,
    amount: 900,
    start: renewalStart,
    end: new Date("2027-03-10T09:00:00.000Z"),
  });
  ctx.clock.set(renewalStart);
  expect(await ctx.ops.syncPurchase({ kind: "payment", id: "pay_ren_2" })).toEqual({ status: "synced" });
  await assertRenewalSyncOutcome(ctx, renewalStart);
}, 30_000);

async function seedResolvableMismatches(database: SyncCtx["database"], tenantId: SyncCtx["tenantId"]) {
  await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      `INSERT INTO app.billing_mismatches (tenant_id, kind, dodo_reference, account_tenant_id, found_at)
        VALUES (app.current_tenant_id(), 'unknown_purchase', 'pay_res_1', $1, $2),
          (app.current_tenant_id(), 'second_subscription', 'sub_res_1', $1, $2),
          (app.current_tenant_id(), 'partial_refund', 'pay_res_1', $1, $2)`,
      [tenantId, baseTime],
    ),
  );
}

test("clean sync auto-resolves matching open mismatches while leaving partial_refund open", async () => {
  const { tenantId, database, dodo, ops, seedOrder } = await setupSyncEnv();
  const orderId = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000541", 300);
  seedPurchase(dodo, { orderId, tenantId, subId: "sub_res_1", payId: "pay_res_1" });
  await seedResolvableMismatches(database, tenantId);
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_res_1" })).toEqual({ status: "synced" });
  const rows = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      `SELECT kind, dodo_reference, resolved_reason, resolved_by, (resolved_at IS NOT NULL) AS resolved FROM app.billing_mismatches WHERE account_tenant_id = $1 ORDER BY kind`,
      [tenantId],
    ),
  );
  expect(rows).toEqual([
    {
      kind: "partial_refund",
      dodo_reference: "pay_res_1",
      resolved_reason: null,
      resolved_by: null,
      resolved: false,
    },
    ...["second_subscription", "unknown_purchase"].map((kind) => ({
      kind,
      dodo_reference: kind === "second_subscription" ? "sub_res_1" : "pay_res_1",
      resolved_reason: "reconciled",
      resolved_by: "system",
      resolved: true,
    })),
  ]);
}, 30_000);
