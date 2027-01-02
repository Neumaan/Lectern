import { expect, test } from "vitest";
import { addUtcMonths, createCustomer, readSubscriptionState } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { putDodoPurchase, setupSyncedSubscriber, starterCatalog } from "../dodo-records-fixture.ts";

const returnUrl = "https://app.example.test/app/billing";
const openAccount = provisionedAccounts();
const jan10 = new Date("2027-01-10T09:00:00.000Z");
const feb10 = addUtcMonths(jan10, 1);
const mar10 = addUtcMonths(jan10, 2);

async function setupGraceAccount(requestKey: string, suffix: string) {
  const ctx = await setupSyncedSubscriber({
    openAccount,
    anchor: jan10,
    end: feb10,
    requestKey,
    subId: `sub_${suffix}`,
    payId: `pay_${suffix}1`,
    graceDays: 7,
  });
  const customer = createCustomer({
    database: ctx.database,
    now: ctx.clock.now,
    catalog: () => Promise.resolve(starterCatalog),
    selling: { dodo: ctx.dodoOptions, returnUrl, sessionMinutes: 60 },
    syncPurchase: (target) => ctx.ops.syncPurchase(target),
  });
  const inGrace = new Date("2027-02-12T09:00:00.000Z");
  ctx.clock.set(inGrace);
  putDodoPurchase(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: `pay_${suffix}2`,
    start: feb10,
    end: mar10,
    payStatus: "failed",
    subStatus: "on_hold",
  });
  await ctx.ops.syncPurchase({ kind: "subscription", id: ctx.subId });
  return { ...ctx, customer, inGrace };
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
  putDodoPurchase(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: "pay_retry_1",
    start: feb10,
    end: mar10,
  });
  await ctx.ops.syncPurchase({ kind: "payment", id: "pay_retry_1" });
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) =>
      readSubscriptionState(tx, { graceDays: 7, now: ctx.inGrace }),
    ),
  ).toMatchObject({ state: "active", paidAccess: true, renewalStatus: "ok" });
}, 30_000);

test("cancelled or failed updates change nothing and allow another try", async () => {
  const ctx = await setupGraceAccount("0199f0c0-0000-7000-8000-000000000602", "card2");
  expect(
    (await ctx.customer.updatePaymentMethod(ctx.tenantId, { requestKey: "0199f0c0-0000-7000-8000-000000000702" }))
      .status,
  ).toBe("open");
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) =>
      readSubscriptionState(tx, { graceDays: 7, now: ctx.inGrace }),
    ),
  ).toMatchObject({ state: "grace", paidAccess: true, renewalStatus: "failed" });
  ctx.dodo.records.failures.set(`/subscriptions/${ctx.subId}/update-payment-method`, 422);
  expect(
    await ctx.customer.updatePaymentMethod(ctx.tenantId, { requestKey: "0199f0c0-0000-7000-8000-000000000703" }),
  ).toEqual({ status: "refused", reason: "unavailable" });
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
  ).toEqual({ status: "refused", reason: "no_subscription" });
  expect(ctx.dodo.records.paymentMethodUpdates).toEqual([]);
  ctx.clock.set(new Date("2027-02-20T09:00:00.000Z"));
  expect(
    await ctx.customer.updatePaymentMethod(ctx.tenantId, { requestKey: "0199f0c0-0000-7000-8000-000000000706" }),
  ).toEqual({ status: "refused", reason: "subscription_ended" });
  expect(ctx.dodo.records.paymentMethodUpdates).toEqual([]);
}, 30_000);
