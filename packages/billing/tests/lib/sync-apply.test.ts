import { expect, test } from "vitest";
import { createOperations, readWallet } from "../../index.ts";
import { baseTime, defaultOpsTenantId, seedPurchase, setupSyncEnv } from "./sync-fixture.ts";

function buildAccessEndedTracker(env: Awaited<ReturnType<typeof setupSyncEnv>>) {
  const seen = new Set<string>();
  const endedCalls: string[] = [];
  const delivered: string[] = [];
  const ops = createOperations({
    database: env.database,
    operationsTenantId: defaultOpsTenantId,
    dodo: env.dodoOptions,
    deadlineMs: env.dodoOptions.deadlineMs,
    now: env.clock.now,
    graceDays: 7,
    onAccessEnded: (_tx, subscriptionId) => {
      if (seen.has(subscriptionId)) return Promise.resolve(false);
      seen.add(subscriptionId);
      endedCalls.push(subscriptionId);
      return Promise.resolve(true);
    },
    deliverNotices: (id) => {
      delivered.push(id);
      return Promise.resolve();
    },
  });
  return { ops, endedCalls, delivered };
}

test("syncPurchase applies a clean purchase and fires access-ended callbacks once when ended", async () => {
  const env = await setupSyncEnv();
  const orderId = await env.seedOrder(env.tenantId, "0199f0c0-0000-7000-8000-000000000701");
  seedPurchase(env.dodo, { orderId, tenantId: env.tenantId, subId: "sub_apply", payId: "pay_apply" });
  const { ops, endedCalls, delivered } = buildAccessEndedTracker(env);
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_apply" })).toEqual({ status: "synced" });
  expect((await env.database.withTenant(env.tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(300);
  expect([endedCalls, delivered]).toEqual([[], []]);
  const [orderRow] = await env.database.withTenant(env.tenantId, (tx) =>
    tx.execute("SELECT status FROM app.billing_orders WHERE id = $1", [orderId]),
  );
  expect(orderRow).toEqual({ status: "paid" });
  const sub = env.dodo.records.subscriptions.get("sub_apply");
  if (sub === undefined) throw new Error("Expected seeded subscription sub_apply");
  env.dodo.records.subscriptions.set("sub_apply", {
    ...sub,
    status: "cancelled",
    cancel_at_next_billing_date: true,
  });
  env.clock.set(new Date("2027-02-11T09:00:00.000Z"));
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_apply" })).toEqual({ status: "synced" });
  env.clock.set(new Date("2027-02-11T09:01:00.000Z"));
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_apply" })).toEqual({ status: "synced" });
  const [subRow] = await env.database.withTenant(env.tenantId, (tx) =>
    tx.execute("SELECT id, dodo_status FROM app.subscriptions"),
  );
  expect(subRow?.["dodo_status"]).toBe("cancelled");
  expect([endedCalls, delivered]).toEqual([[subRow?.["id"]], [env.tenantId]]);
}, 30_000);
