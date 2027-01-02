import { expect, test } from "vitest";
import {
  addUtcMonths,
  createOperations,
  endExpiredGrace,
  grantCredits,
  readSubscriptionState,
  readWallet,
} from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { defaultOpsTenantId, putDodoPurchase, setupSyncedSubscriber } from "../dodo-records-fixture.ts";

const openAccount = provisionedAccounts();
const jan10 = new Date("2027-01-10T09:00:00.000Z");
const feb10 = addUtcMonths(jan10, 1);
const mar10 = addUtcMonths(jan10, 2);

const setupAccount = (requestKey: string, suffix: string) =>
  setupSyncedSubscriber({
    openAccount,
    anchor: jan10,
    end: feb10,
    requestKey,
    subId: `sub_${suffix}`,
    payId: `pay_${suffix}1`,
  });

test("during grace no monthly credits arrive, unexpired packs work, and paying restores active", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000401", "g1");
  await ctx.database.withTenant(ctx.tenantId, (tx) =>
    grantCredits(tx, { source: "pack", key: "pack_1", credits: 100, startsAt: jan10, expiresAt: mar10 }, jan10),
  );
  const inGrace = new Date("2027-02-12T09:00:00.000Z");
  ctx.clock.set(inGrace);
  putDodoPurchase(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: "pay_g12",
    start: feb10,
    end: mar10,
    payStatus: "failed",
    subStatus: "on_hold",
  });
  await ctx.ops.syncPurchase({ kind: "subscription", id: ctx.subId });
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) => readSubscriptionState(tx, { graceDays: 7, now: inGrace })),
  ).toMatchObject({ state: "grace", paidAccess: true, renewalStatus: "failed" });
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, inGrace))).available).toBe(100);
  putDodoPurchase(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: "pay_g13",
    start: feb10,
    end: mar10,
  });
  await ctx.ops.syncPurchase({ kind: "payment", id: "pay_g13" });
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) => readSubscriptionState(tx, { graceDays: 7, now: inGrace })),
  ).toMatchObject({ state: "active", paidAccess: true, renewalStatus: "ok" });
}, 30_000);

async function countLiveSubs(ctx: Awaited<ReturnType<typeof setupAccount>>) {
  const [live] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.subscriptions WHERE ended_at IS NULL"),
  );
  return live?.["n"];
}

function runEndExpiredGrace(ctx: Awaited<ReturnType<typeof setupAccount>>) {
  return endExpiredGrace(
    { database: ctx.database, dodo: ctx.dodo.options, deadlineMs: 5_000, now: ctx.clock.now },
    ctx.tenantId,
    7,
  );
}

test("when grace ends Lectern cancels the subscription in Dodo and allows a fresh plan", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000402", "g2");
  const afterGrace = new Date("2027-02-17T09:00:00.000Z");
  ctx.clock.set(afterGrace);
  expect(await runEndExpiredGrace(ctx)).toEqual({ ended: true });
  expect(ctx.dodo.records.subscriptions.get(ctx.subId)?.status).toBe("cancelled");
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) =>
      readSubscriptionState(tx, { graceDays: 7, now: afterGrace }),
    ),
  ).toMatchObject({ state: "ended", paidAccess: false });
  expect(await countLiveSubs(ctx)).toBe(0);
}, 30_000);

test("sync invokes onAccessEnded inside the transaction and delivers after commit when access ends", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000403", "g3");
  const events: string[] = [];
  const ops = createOperations({
    database: ctx.database,
    operationsTenantId: defaultOpsTenantId,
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
  ctx.clock.set(new Date("2027-02-17T09:00:00.000Z"));
  ctx.dodo.records.failures.set(`/subscriptions/${ctx.subId}`, 422);
  expect(await runEndExpiredGrace(ctx)).toEqual({ ended: false });
  expect(await countLiveSubs(ctx)).toBe(1);
}, 30_000);

test("sync delivers queued accessEnded even when recording an unknown renewal product mismatch", async () => {
  const ctx = await setupAccount("0199f0c0-0000-7000-8000-000000000405", "g5");
  putDodoPurchase(ctx.dodo, {
    orderId: ctx.orderId,
    tenantId: ctx.tenantId,
    subId: ctx.subId,
    payId: "pay_g52",
    productId: "mystery-product",
    start: feb10,
    end: mar10,
  });
  const delivered: string[] = [];
  const ops = createOperations({
    database: ctx.database,
    operationsTenantId: defaultOpsTenantId,
    dodo: ctx.dodo.options,
    deadlineMs: 5_000,
    now: () => new Date("2027-03-20T09:00:00.000Z"),
    graceDays: 7,
    onAccessEnded: () => Promise.resolve(true),
    deliverNotices: (tenantId) => {
      delivered.push(tenantId);
      return Promise.resolve();
    },
  });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_g52" })).toEqual({
    status: "mismatch",
    kind: "unknown_renewal_product",
  });
  expect(delivered).toEqual([ctx.tenantId]);
}, 30_000);

test("annual grants and subscription state stop on dispute_cancelled via terminalLostDisputeStatuses", async () => {
  const jan31 = new Date("2027-01-31T10:00:00.000Z");
  const feb28 = addUtcMonths(jan31, 1);
  const ctx = await setupSyncedSubscriber({
    openAccount,
    anchor: jan31,
    end: addUtcMonths(jan31, 12),
    intervalMonths: 12,
    requestKey: "0199f0c0-0000-7000-8000-000000000406",
    subId: "sub_g6",
    payId: "pay_g6",
  });
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, jan31))).available).toBe(300);
  await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("UPDATE app.payments SET dispute_status = 'dispute_cancelled' WHERE dodo_payment_id = 'pay_g6'"),
  );
  expect((await ctx.database.withTenant(ctx.tenantId, (tx) => readWallet(tx, feb28))).available).toBe(0);
  const [grantCount] = await ctx.database.withTenant(ctx.tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.credit_grants"),
  );
  expect(grantCount?.["n"]).toBe(1);
  expect(
    await ctx.database.withTenant(ctx.tenantId, (tx) => readSubscriptionState(tx, { graceDays: 7, now: feb28 })),
  ).toMatchObject({ state: "ended", paidAccess: false, entitlement: "expired" });
}, 30_000);
