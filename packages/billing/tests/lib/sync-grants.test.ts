import type { TenantTransaction } from "@acme/db";
import { expect, test } from "vitest";
import { readWallet } from "../../index.ts";
import { putDodoPayment } from "../dodo-records-fixture.ts";
import { baseTime, setupSyncEnv } from "./sync-fixture.ts";

const dayMs = 86_400_000;
const packCustomer = { customer_id: "cus_pack", email: "buyer@example.com", name: "Buyer" };

async function seedPackPurchase(
  env: Awaited<ReturnType<typeof setupSyncEnv>>,
  input: { requestKey: string; paymentId: string; chargedAt: Date },
) {
  const orderId = await env.seedOrder(env.tenantId, input.requestKey, {
    kind: "pack",
    offerKey: "medium",
    validDays: 90,
    credits: 500,
    usdCents: 2000,
    productId: "pack-medium",
  });
  putDodoPayment(env.dodo, {
    paymentId: input.paymentId,
    subscriptionId: null,
    customer: packCustomer,
    productId: "pack-medium",
    amount: 2000,
    status: "succeeded",
    createdAt: input.chargedAt,
    metadata: { order_id: orderId, tenant_id: env.tenantId },
  });
}

test("syncPurchase grants a credit pack once with expiry counted from chargedAt", async () => {
  const env = await setupSyncEnv();
  const chargedAt = new Date("2027-01-12T15:30:00.000Z");
  const syncTime = new Date("2027-01-15T09:00:00.000Z");
  const expectedExpiry = new Date(chargedAt.getTime() + 90 * dayMs);
  await seedPackPurchase(env, {
    requestKey: "0199f0c0-0000-7000-8000-000000000801",
    paymentId: "pay_pack_1",
    chargedAt,
  });
  env.clock.set(syncTime);
  expect(await env.ops.syncPurchase({ kind: "payment", id: "pay_pack_1" })).toEqual({ status: "synced" });
  expect(await env.ops.syncPurchase({ kind: "payment", id: "pay_pack_1" })).toEqual({ status: "synced" });
  const inTenant = <T>(fn: (tx: TenantTransaction) => Promise<T>) => env.database.withTenant(env.tenantId, fn);
  const wallet = await inTenant((tx) => readWallet(tx, syncTime));
  expect(wallet.available).toBe(500);
  expect(wallet.batches).toEqual([
    {
      source: "pack",
      credits: 500,
      remaining: 500,
      startsAt: chargedAt,
      expiresAt: expectedExpiry,
      frozen: false,
    },
  ]);
  const [grantCount] = await inTenant((tx) => tx.execute("SELECT COUNT(*)::int AS n FROM app.credit_grants"));
  expect(grantCount?.["n"]).toBe(1);
  expect((await inTenant((tx) => readWallet(tx, new Date(expectedExpiry.getTime() - 1)))).available).toBe(500);
  expect((await inTenant((tx) => readWallet(tx, expectedExpiry))).available).toBe(0);
}, 30_000);

test("syncPurchase marks an already-expired pack order paid without granting credits", async () => {
  const env = await setupSyncEnv();
  await seedPackPurchase(env, {
    requestKey: "0199f0c0-0000-7000-8000-000000000802",
    paymentId: "pay_pack_expired",
    chargedAt: new Date("2026-09-01T12:00:00.000Z"),
  });
  expect(await env.ops.syncPurchase({ kind: "payment", id: "pay_pack_expired" })).toEqual({
    status: "synced",
  });
  expect((await env.database.withTenant(env.tenantId, (tx) => readWallet(tx, baseTime))).available).toBe(0);
  const grants = await env.database.withTenant(env.tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.credit_grants"),
  );
  expect(grants[0]?.["n"]).toBe(0);
}, 30_000);
