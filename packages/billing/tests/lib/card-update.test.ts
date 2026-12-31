import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { addUtcMonths, createCustomer, createOperations, readSubscriptionState } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const returnUrl = "https://app.example.test/app/billing";
const openAccount = provisionedAccounts();
const jan10 = new Date("2027-01-10T09:00:00.000Z");
const feb10 = addUtcMonths(jan10, 1);
const mar10 = addUtcMonths(jan10, 2);

const catalog = () =>
  Promise.resolve({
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
        prices: [{ intervalMonths: 1, usdCents: 1_500, taxIncluded: false, dodoProductId: "starter-1" }],
      },
    ],
  });

type SeedSub = {
  orderId: string;
  tenantId: string;
  subId: string;
  payId: string;
  start: Date;
  end: Date;
  status?: "succeeded" | "failed";
  subStatus?: "active" | "on_hold" | "cancelled";
};

function seedDodoSub(dodo: Awaited<ReturnType<typeof startDodo>>, input: SeedSub) {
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
    total_amount: 1_500,
    tax: 0,
    currency: "USD",
    status: input.status ?? "succeeded",
    created_at: start,
    metadata,
    refunds: [],
    disputes: [],
  });
}

async function insertOrder(account: Awaited<ReturnType<typeof openAccount>>, requestKey: string): Promise<string> {
  const [row] = await account.database.withTenant(account.tenantId, async (tx) => {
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
  return String(row?.["id"]);
}

async function setupGraceAccount(requestKey: string, suffix: string) {
  const account = await openAccount(jan10);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  let current = jan10;
  const clock = { set: (date: Date) => (current = date), now: () => current };
  const ops = createOperations({
    database: account.database,
    operationsTenantId,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: clock.now,
    graceDays: 7,
  });
  const customer = createCustomer({
    database: account.database,
    now: clock.now,
    catalog,
    selling: { dodo: dodo.options, returnUrl, sessionMinutes: 60 },
    syncPurchase: (target) => ops.syncPurchase(target),
  });
  const orderId = await insertOrder(account, requestKey);
  const subId = `sub_${suffix}`;
  const base = { orderId, tenantId: account.tenantId, subId };
  seedDodoSub(dodo, { ...base, payId: `pay_${suffix}1`, start: jan10, end: feb10 });
  await ops.syncPurchase({ kind: "payment", id: `pay_${suffix}1` });
  const inGrace = new Date("2027-02-12T09:00:00.000Z");
  clock.set(inGrace);
  seedDodoSub(dodo, {
    ...base,
    payId: `pay_${suffix}2`,
    start: feb10,
    end: mar10,
    status: "failed",
    subStatus: "on_hold",
  });
  await ops.syncPurchase({ kind: "subscription", id: subId });
  return { ...account, dodo, clock, ops, customer, orderId, subId, inGrace };
}

test("during grace, updating the card opens Dodo's hosted page returning to billing and restores the plan after sync", async () => {
  const ctx = await setupGraceAccount("0199f0c0-0000-7000-8000-000000000601", "card1");
  const key = "0199f0c0-0000-7000-8000-000000000701";
  const opened = await ctx.customer.updatePaymentMethod(ctx.tenantId, { requestKey: key });
  expect(opened.status).toBe("open");
  if (opened.status !== "open") return;
  expect(opened.url.startsWith(`${ctx.dodo.options.checkoutOrigin}/update-payment-method/`)).toBe(true);
  expect(ctx.dodo.records.paymentMethodUpdates).toEqual([
    {
      subscriptionId: ctx.subId,
      idempotencyKey: key,
      returnUrl,
      paymentLink: opened.url,
      paymentId: "pay_retry_1",
    },
  ]);
  seedDodoSub(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: "pay_retry_1",
    start: feb10,
    end: mar10,
    status: "succeeded",
    subStatus: "active",
  });
  await ctx.ops.syncPurchase({ kind: "payment", id: "pay_retry_1" });
  const restored = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: 7, now: ctx.inGrace }),
  );
  expect(restored).toMatchObject({ state: "active", paidAccess: true, renewalStatus: "ok" });
}, 30_000);

test("cancelled or failed updates change nothing and allow another try", async () => {
  const ctx = await setupGraceAccount("0199f0c0-0000-7000-8000-000000000602", "card2");
  expect(
    (await ctx.customer.updatePaymentMethod(ctx.tenantId, { requestKey: "0199f0c0-0000-7000-8000-000000000702" }))
      .status,
  ).toBe("open");
  const afterCancel = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    readSubscriptionState(tx, { graceDays: 7, now: ctx.inGrace }),
  );
  expect(afterCancel).toMatchObject({ state: "grace", paidAccess: true, renewalStatus: "failed" });
  ctx.dodo.records.failures.set(`/subscriptions/${ctx.subId}/update-payment-method`, 422);
  expect(
    await ctx.customer.updatePaymentMethod(ctx.tenantId, { requestKey: "0199f0c0-0000-7000-8000-000000000703" }),
  ).toEqual({
    status: "refused",
    reason: "unavailable",
  });
  ctx.dodo.records.failures.delete(`/subscriptions/${ctx.subId}/update-payment-method`);
  expect(
    (await ctx.customer.updatePaymentMethod(ctx.tenantId, { requestKey: "0199f0c0-0000-7000-8000-000000000704" }))
      .status,
  ).toBe("open");
}, 30_000);

test("card updates are isolated by tenant and refused when no live subscription exists", async () => {
  const ctx = await setupGraceAccount("0199f0c0-0000-7000-8000-000000000603", "card3");
  const other = await openAccount(jan10);
  expect(
    await ctx.customer.updatePaymentMethod(other.tenantId, { requestKey: "0199f0c0-0000-7000-8000-000000000705" }),
  ).toEqual({
    status: "refused",
    reason: "no_subscription",
  });
  expect(ctx.dodo.records.paymentMethodUpdates).toEqual([]);
  ctx.clock.set(new Date("2027-02-20T09:00:00.000Z"));
  expect(
    await ctx.customer.updatePaymentMethod(ctx.tenantId, { requestKey: "0199f0c0-0000-7000-8000-000000000706" }),
  ).toEqual({
    status: "refused",
    reason: "subscription_ended",
  });
  expect(ctx.dodo.records.paymentMethodUpdates).toEqual([]);
}, 30_000);
