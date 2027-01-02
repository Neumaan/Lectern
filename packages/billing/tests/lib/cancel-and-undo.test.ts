import { expect, test } from "vitest";
import { addUtcMonths, createCustomer, readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { setupSyncedSubscriber, starterCatalog } from "../dodo-records-fixture.ts";
import { readSubState } from "../plan-change-assertions.ts";

const openAccount = provisionedAccounts();
const jan10 = new Date("2027-01-10T09:00:00.000Z");
const feb10 = addUtcMonths(jan10, 1);
const mar10 = addUtcMonths(jan10, 2);
const jan10NextYear = addUtcMonths(jan10, 12);
const key = (n: number) => `0199f0c0-0000-4000-9000-${String(n).padStart(12, "0")}`;

async function setupSubscriber(opts: {
  requestKey: string;
  suffix: string;
  intervalMonths?: 1 | 12;
  deadlineMs?: number;
}) {
  const intervalMonths = opts.intervalMonths ?? 1;
  const ctx = await setupSyncedSubscriber({
    openAccount,
    anchor: jan10,
    end: intervalMonths === 12 ? jan10NextYear : feb10,
    requestKey: opts.requestKey,
    subId: `sub_${opts.suffix}`,
    payId: `pay_${opts.suffix}`,
    intervalMonths,
    graceDays: 7,
    dodoOverrides: { deadlineMs: opts.deadlineMs ?? 5_000, baseBackoffMs: 5, maxBackoffMs: 10 },
  });
  const selling = { dodo: ctx.dodoOptions, returnUrl: "https://app.example.test/app/billing", sessionMinutes: 60 };
  const customer = createCustomer({
    database: ctx.database,
    now: ctx.clock.now,
    catalog: () => Promise.resolve(starterCatalog),
    selling,
  });
  return { ...ctx, customer };
}

test("cancelling stops renewal in Dodo while keeping paid access, and undo restores it before period end", async () => {
  const ctx = await setupSubscriber({ requestKey: key(1), suffix: "cu1" });
  const cancelled = await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(101) });
  expect(cancelled).toEqual({ status: "ok", state: "ending", periodEnd: feb10.toISOString() });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(true);
  const afterCancel = await readSubState(ctx.database, ctx.tenantId, jan10);
  expect([afterCancel.state, afterCancel.paidAccess, afterCancel.renewalStatus]).toEqual([
    "ending",
    true,
    "cancelled",
  ]);
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(101) })).toEqual(cancelled);
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(102) })).toEqual(cancelled);
  const restored = await ctx.customer.undoCancellation(ctx.tenantId, { requestKey: key(103) });
  expect(restored).toEqual({ status: "ok", state: "active", periodEnd: feb10.toISOString() });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(false);
  expect(await readSubState(ctx.database, ctx.tenantId, jan10)).toMatchObject({
    state: "active",
    paidAccess: true,
    renewalStatus: "ok",
  });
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
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, feb10))).available).toBe(300);
  ctx.clock.set(mar10);
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, mar10))).available).toBe(300);
}, 30_000);

test("a Dodo timeout leaves local state unchanged until a retry confirms cancellation", async () => {
  const ctx = await setupSubscriber({ requestKey: key(4), suffix: "cu4", deadlineMs: 120 });
  const release = ctx.dodo.records.pause(`/subscriptions/${ctx.subId}`);
  await expect(ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(401) })).rejects.toThrow();
  release();
  expect(await readSubState(ctx.database, ctx.tenantId, jan10)).toMatchObject({
    state: "active",
    renewalStatus: "ok",
  });
  expect(await ctx.customer.cancelSubscription(ctx.tenantId, { requestKey: key(401) })).toEqual({
    status: "ok",
    state: "ending",
    periodEnd: feb10.toISOString(),
  });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.cancel_at_next_billing_date).toBe(true);
  expect(await readSubState(ctx.database, ctx.tenantId, jan10)).toMatchObject({
    state: "ending",
    renewalStatus: "cancelled",
  });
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
  expect(await readSubState(second.database, second.tenantId, jan10)).toMatchObject({
    state: "active",
    renewalStatus: "ok",
  });
}, 30_000);
