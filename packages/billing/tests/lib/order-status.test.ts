import type { TenantId } from "@acme/ids";
import { expect, test } from "vitest";
import type { startDodo } from "../../../../tests/fakes/dodo.ts";
import { readOrderStatus, readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { seedBillingOrder, seedPaymentRow } from "../billing-test-seed.ts";
import { createOpsClockEnv, putDodoPayment, putDodoPurchase } from "../dodo-records-fixture.ts";

const baseTime = new Date("2027-01-10T09:00:00.000Z");
const periodEnd = new Date("2027-02-10T09:00:00.000Z");
const openAccount = provisionedAccounts();

function makeOrderSeeder(database: Parameters<typeof seedBillingOrder>[0]) {
  return (tenantId: TenantId, requestKey: string, opts: { kind?: "plan" | "pack"; key?: string } = {}) => {
    const kind = opts.kind ?? "plan";
    return seedBillingOrder(database, tenantId, {
      requestKey,
      kind,
      offerKey: opts.key ?? (kind === "pack" ? "small" : "starter"),
      intervalMonths: kind === "plan" ? 1 : null,
      validDays: kind === "pack" ? 365 : null,
      productId: "starter-1",
      sessionId: `cks_status_${requestKey}`,
      checkoutUrl: `https://test.checkout.dodopayments.com/session/cks_status_${requestKey}`,
      createdAt: baseTime,
    });
  };
}

async function setup() {
  const owner = await openAccount(baseTime);
  const other = await openAccount(baseTime);
  const env = await createOpsClockEnv(owner.database, baseTime);
  const seedOrder = makeOrderSeeder(owner.database);
  const seedPayment = (input: {
    tenantId: TenantId;
    orderId: string;
    paymentId: string;
    status: string;
    subscriptionId?: string | null;
  }) =>
    owner.database.withTenant(input.tenantId, (tx) =>
      seedPaymentRow(tx, {
        paymentId: input.paymentId,
        orderId: input.orderId,
        subscriptionId: input.subscriptionId ?? null,
        status: input.status,
        chargedAt: baseTime,
      }),
    );
  const checkStatus = (tenantId: TenantId, orderId: string) =>
    readOrderStatus(
      { database: owner.database, now: env.clock.now, syncPurchase: (target) => env.ops.syncPurchase(target) },
      tenantId,
      orderId,
    );
  return { owner, other, database: owner.database, ...env, seedOrder, seedPayment, checkStatus };
}

function seedPaidPlan(
  dodo: Awaited<ReturnType<typeof startDodo>>,
  ids: { orderId: string; tenantId: string; subId: string; payId: string },
) {
  putDodoPurchase(dodo, {
    ...ids,
    email: "buyer-secret@example.com",
    name: "Buyer Secret",
    start: baseTime,
    end: periodEnd,
  });
}

test("pending order stays pending and return alone grants nothing when Dodo has no payment", async () => {
  const { owner, database, seedOrder, checkStatus } = await setup();
  const orderId = await seedOrder(owner.tenantId, "0199f0c0-0000-7000-8000-000000000301");
  const status = await checkStatus(owner.tenantId, orderId);
  expect(status).toEqual({ orderId, status: "pending", kind: "plan", planKey: "starter", intervalMonths: 1 });
  expect((await database.withTenant(owner.tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(0);
  expect(
    await database.withTenant(owner.tenantId, (tx) => tx.execute("SELECT id FROM app.subscriptions")),
  ).toEqual([]);
}, 30_000);

test("pending order with a payment reference syncs and becomes confirmed once Dodo says paid", async () => {
  const { owner, database, dodo, seedOrder, seedPayment, checkStatus } = await setup();
  const orderId = await seedOrder(owner.tenantId, "0199f0c0-0000-7000-8000-000000000302");
  await seedPayment({
    tenantId: owner.tenantId,
    orderId,
    paymentId: "pay_sync_confirm",
    status: "processing",
    subscriptionId: "sub_sync_confirm",
  });
  seedPaidPlan(dodo, { orderId, tenantId: owner.tenantId, subId: "sub_sync_confirm", payId: "pay_sync_confirm" });
  const status = await checkStatus(owner.tenantId, orderId);
  expect(status).toEqual({
    orderId,
    status: "confirmed",
    kind: "plan",
    planKey: "starter",
    intervalMonths: 1,
    initialSubscription: true,
  });
  expect(Object.keys(status ?? {}).toSorted()).toEqual([
    "initialSubscription",
    "intervalMonths",
    "kind",
    "orderId",
    "planKey",
    "status",
  ]);
  const serialized = JSON.stringify(status);
  for (const s of ["starter-1", "buyer-secret@example.com", "1500", "cks_status_"])
    expect(serialized).not.toContain(s);
  expect((await database.withTenant(owner.tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(300);
}, 30_000);

test("failed payment returns failed and grants nothing", async () => {
  const { owner, database, dodo, seedOrder, seedPayment, checkStatus } = await setup();
  const orderId = await seedOrder(owner.tenantId, "0199f0c0-0000-7000-8000-000000000303");
  await seedPayment({ tenantId: owner.tenantId, orderId, paymentId: "pay_failed_1", status: "processing" });
  putDodoPayment(dodo, {
    paymentId: "pay_failed_1",
    subscriptionId: null,
    customer: { customer_id: "cus_fail", email: "fail@example.com", name: "Fail" },
    status: "failed",
    createdAt: baseTime,
    metadata: { order_id: orderId, tenant_id: owner.tenantId },
  });
  const status = await checkStatus(owner.tenantId, orderId);
  expect(status).toEqual({
    orderId,
    status: "failed",
    kind: "plan",
    planKey: "starter",
    intervalMonths: 1,
    failureReason: "failed",
  });
  expect((await database.withTenant(owner.tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(0);
}, 30_000);

test("another tenant's order returns undefined identically to a missing or malformed order ID", async () => {
  const { owner, other, database, clock, ops, seedOrder } = await setup();
  const orderId = await seedOrder(owner.tenantId, "0199f0c0-0000-7000-8000-000000000304");
  const reader = {
    database,
    now: clock.now,
    syncPurchase: (target: Parameters<typeof ops.syncPurchase>[0]) => ops.syncPurchase(target),
  };
  expect(await readOrderStatus(reader, other.tenantId, orderId)).toBeUndefined();
  expect(await readOrderStatus(reader, other.tenantId, "0199f0c0-0000-7000-8000-000000009999")).toBeUndefined();
  expect(await readOrderStatus(reader, owner.tenantId, "not-a-uuid")).toBeUndefined();
}, 30_000);

test("works without syncPurchase and returns packKey without plan fields for pack orders", async () => {
  const { owner, database, clock, seedOrder } = await setup();
  const orderId = await seedOrder(owner.tenantId, "0199f0c0-0000-7000-8000-000000000305", {
    kind: "pack",
    key: "small",
  });
  const status = await readOrderStatus({ database, now: clock.now }, owner.tenantId, orderId);
  expect(status).toEqual({ orderId, status: "pending", kind: "pack", packKey: "small" });
  expect(Object.keys(status ?? {}).toSorted()).toEqual(["kind", "orderId", "packKey", "status"]);
  clock.set(new Date(baseTime.getTime() + 60 * 60_000));
  expect(await readOrderStatus({ database, now: clock.now }, owner.tenantId, orderId)).toEqual({
    orderId,
    status: "pending",
    kind: "pack",
    packKey: "small",
  });
}, 30_000);

function makeRecoveryPaymentList(orderId: string, tenantId: TenantId) {
  const base = {
    productId: "starter-1",
    totalCents: 1500,
    taxCents: 0,
    currency: "USD",
    status: "succeeded",
    chargedAt: baseTime,
    refunds: [],
    disputes: [],
  };
  return [
    {
      ...base,
      paymentId: "pay_other_order",
      subscriptionId: undefined,
      reference: { orderId: "0199f0c0-0000-7000-8000-000000009998", tenantId },
    },
    { ...base, paymentId: "pay_recover_1", subscriptionId: "sub_recover_1", reference: { orderId, tenantId } },
  ];
}

test("open order with no local payment recovers a missing webhook via listCustomerPayments", async () => {
  const { owner, database, dodo, clock, ops, seedOrder } = await setup();
  const orderId = await seedOrder(owner.tenantId, "0199f0c0-0000-7000-8000-000000000306");
  await database.withTenant(owner.tenantId, (tx) =>
    tx.execute(
      "UPDATE app.billing_accounts SET dodo_customer_id = 'cus_recover_1' WHERE tenant_id = app.current_tenant_id()",
    ),
  );
  seedPaidPlan(dodo, { orderId, tenantId: owner.tenantId, subId: "sub_recover_1", payId: "pay_recover_1" });
  const seenCustomerIds: string[] = [];
  const status = await readOrderStatus(
    {
      database,
      now: clock.now,
      syncPurchase: (target) => ops.syncPurchase(target),
      listCustomerPayments: (customerId) => {
        seenCustomerIds.push(customerId);
        return Promise.resolve(makeRecoveryPaymentList(orderId, owner.tenantId));
      },
    },
    owner.tenantId,
    orderId,
  );
  expect(seenCustomerIds).toEqual(["cus_recover_1"]);
  expect(status).toEqual({
    orderId,
    status: "confirmed",
    kind: "plan",
    planKey: "starter",
    intervalMonths: 1,
    initialSubscription: true,
  });
  expect(JSON.stringify(status)).not.toContain("cus_recover_1");
  expect(JSON.stringify(status)).not.toContain("buyer-secret@example.com");
  expect((await database.withTenant(owner.tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(300);
}, 30_000);
