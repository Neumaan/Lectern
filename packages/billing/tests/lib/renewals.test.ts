import { expect, test } from "vitest";
import { addUtcMonths, createCustomer, readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { seedBillingOrder } from "../billing-test-seed.ts";
import {
  createOpsClockEnv,
  defaultOpsTenantId,
  putDodoPurchase,
  starterCatalog,
  type DodoPurchaseSeed,
} from "../dodo-records-fixture.ts";

const openAccount = provisionedAccounts();

async function setup(anchor: Date) {
  const { tenantId, database } = await openAccount(anchor);
  const { dodo, clock, ops } = await createOpsClockEnv(database, anchor);
  const seed = (requestKey: string) => seedBillingOrder(database, tenantId, { requestKey, createdAt: anchor });
  return { tenantId, database, clock, ops, seed, put: (input: DodoPurchaseSeed) => putDodoPurchase(dodo, input) };
}

test("monthly renewal starts a new term and expires the prior month without rollover", async () => {
  const jan10 = new Date("2027-01-10T09:00:00.000Z");
  const [feb10, mar10] = [addUtcMonths(jan10, 1), addUtcMonths(jan10, 2)];
  const { tenantId, database, clock, ops, seed, put } = await setup(jan10);
  const orderId = await seed("0199f0c0-0000-7000-8000-000000000301");
  put({ orderId, tenantId, subId: "sub_m", payId: "pay_m1", start: jan10, end: feb10 });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_m1" })).toEqual({ status: "synced" });
  clock.set(feb10);
  put({ orderId, tenantId, subId: "sub_m", payId: "pay_m2", start: feb10, end: mar10 });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_m2" })).toEqual({ status: "synced" });
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_m" })).toEqual({ status: "synced" });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, feb10))).available).toBe(300);
  const grants = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT source_key, remaining::int AS r FROM app.credit_grants ORDER BY starts_at"),
  );
  expect(grants.map((g) => ({ d: String(g["source_key"]).split(":").at(-1), r: g["r"] }))).toEqual([
    { d: "2027-01-10", r: 0 },
    { d: "2027-02-10", r: 300 },
  ]);
}, 30_000);

test("a renewal for an unknown product keeps agreed credits and records a mismatch", async () => {
  const jan10 = new Date("2027-01-10T09:00:00.000Z");
  const [feb10, mar10] = [addUtcMonths(jan10, 1), addUtcMonths(jan10, 2)];
  const { tenantId, database, clock, ops, seed, put } = await setup(jan10);
  const orderId = await seed("0199f0c0-0000-7000-8000-000000000302");
  put({ orderId, tenantId, subId: "sub_u", payId: "pay_u1", start: jan10, end: feb10 });
  await ops.syncPurchase({ kind: "payment", id: "pay_u1" });
  clock.set(feb10);
  put({
    orderId,
    tenantId,
    subId: "sub_u",
    payId: "pay_u2",
    productId: "mystery-product",
    start: feb10,
    end: mar10,
  });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_u2" })).toEqual({
    status: "mismatch",
    kind: "unknown_renewal_product",
  });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, feb10))).available).toBe(300);
  const mismatches = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      `SELECT kind, dodo_reference, account_tenant_id
        FROM app.billing_mismatches
        WHERE account_tenant_id = $1`,
      [tenantId],
    ),
  );
  expect(mismatches).toEqual([
    { kind: "unknown_renewal_product", dodo_reference: "pay_u2", account_tenant_id: tenantId },
  ]);
}, 30_000);

test("reading billing overview after a period ends syncs the renewal first", async () => {
  const jan10 = new Date("2027-01-10T09:00:00.000Z");
  const [feb10, mar10] = [addUtcMonths(jan10, 1), addUtcMonths(jan10, 2)];
  const { tenantId, database, clock, ops, seed, put } = await setup(jan10);
  const orderId = await seed("0199f0c0-0000-7000-8000-000000000305");
  put({ orderId, tenantId, subId: "sub_o", payId: "pay_o1", start: jan10, end: feb10 });
  await ops.syncPurchase({ kind: "payment", id: "pay_o1" });
  clock.set(feb10);
  put({ orderId, tenantId, subId: "sub_o", payId: "pay_o2", start: feb10, end: mar10 });
  const customer = createCustomer({
    database,
    now: clock.now,
    catalog: () => Promise.resolve(starterCatalog),
    selling: undefined,
    syncPurchase: (target) => ops.syncPurchase(target),
  });
  await customer.overview(tenantId);
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, feb10))).available).toBe(300);
  const [terms] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT COUNT(*)::int AS n FROM app.subscription_terms"),
  );
  expect(terms?.["n"]).toBe(2);
}, 30_000);

test("subscription sync uses the newest succeeded payment and ignores a failed renewal", async () => {
  const jan10 = new Date("2027-01-10T09:00:00.000Z");
  const [feb10, mar10] = [addUtcMonths(jan10, 1), addUtcMonths(jan10, 2)];
  const { tenantId, database, clock, ops, seed, put } = await setup(jan10);
  const orderId = await seed("0199f0c0-0000-7000-8000-000000000306");
  put({ orderId, tenantId, subId: "sub_f", payId: "pay_f1", start: jan10, end: feb10 });
  await ops.syncPurchase({ kind: "subscription", id: "sub_f" });
  clock.set(feb10);
  put({ orderId, tenantId, subId: "sub_f", payId: "pay_f2", start: feb10, end: mar10, payStatus: "failed" });
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_f" })).toEqual({ status: "synced" });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, feb10))).available).toBe(0);
  put({ orderId, tenantId, subId: "sub_f", payId: "pay_f3", start: feb10, end: mar10 });
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_f" })).toEqual({ status: "synced" });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, feb10))).available).toBe(300);
}, 30_000);
