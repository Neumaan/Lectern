import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { addUtcMonths, createCustomer, createOperations, readWallet, type PlanCatalog } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const openAccount = provisionedAccounts();
const catalog: PlanCatalog = {
  version: 1,
  newSalesAllowed: true,
  plans: [
    {
      key: "starter",
      label: "Starter",
      visible: true,
      order: 1,
      monthlyCredits: 300,
      prices: [{ intervalMonths: 1, usdCents: 1500, taxIncluded: false, dodoProductId: "starter-1" }],
    },
  ],
};

type SeedInput = {
  orderId: string;
  tenantId: string;
  subId: string;
  payId: string;
  productId?: string;
  start: Date;
  end: Date;
  status?: "succeeded" | "failed";
};

function putRecord(dodo: Awaited<ReturnType<typeof startDodo>>, input: SeedInput) {
  const productId = input.productId ?? "starter-1";
  const metadata = { order_id: input.orderId, tenant_id: input.tenantId };
  const customer = { customer_id: `cus_${input.subId}`, email: "buyer@example.com", name: "Buyer" };
  dodo.records.subscriptions.set(input.subId, {
    subscription_id: input.subId,
    product_id: productId,
    customer,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: input.start.toISOString(),
    next_billing_date: input.end.toISOString(),
    created_at: input.start.toISOString(),
    metadata,
  });
  dodo.records.payments.set(input.payId, {
    payment_id: input.payId,
    subscription_id: input.subId,
    product_cart: [{ product_id: productId, quantity: 1 }],
    customer,
    total_amount: 1500,
    tax: 0,
    currency: "USD",
    status: input.status ?? "succeeded",
    created_at: input.start.toISOString(),
    metadata,
    refunds: [],
    disputes: [],
  });
}

async function setup(anchor: Date) {
  const { tenantId, database } = await openAccount(anchor);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  let current = anchor;
  const clock = { set: (date: Date) => (current = date), now: () => current };
  const ops = createOperations({
    database,
    operationsTenantId,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: clock.now,
  });
  const seed = async (requestKey: string) => {
    const [row] = await database.withTenant(tenantId, async (tx) => {
      await tx.execute(
        "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT DO NOTHING",
      );
      return tx.execute(
        `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
            tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
          VALUES (app.current_tenant_id(), $1, 'plan', 'starter', 1, 1500, false, 300, 'starter-1', 1,
            $2::timestamptz, $2::timestamptz + interval '1 hour') RETURNING id`,
        [requestKey, anchor],
      );
    });
    return String(row?.["id"]);
  };
  return { tenantId, database, clock, ops, seed, put: (input: SeedInput) => putRecord(dodo, input) };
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
  const summary = grants.map((g) => ({ d: String(g["source_key"]).split(":").at(-1), r: g["r"] }));
  expect(summary).toEqual([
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
  const productId = "mystery-product";
  put({ orderId, tenantId, subId: "sub_u", payId: "pay_u2", productId, start: feb10, end: mar10 });
  const result = await ops.syncPurchase({ kind: "payment", id: "pay_u2" });
  expect(result).toEqual({ status: "mismatch", kind: "unknown_renewal_product" });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, feb10))).available).toBe(300);
  const mismatches = await database.withTenant(operationsTenantId, (tx) =>
    tx.execute("SELECT kind, dodo_reference, account_tenant_id FROM app.billing_mismatches"),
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
    catalog: () => Promise.resolve(catalog),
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
  put({ orderId, tenantId, subId: "sub_f", payId: "pay_f2", start: feb10, end: mar10, status: "failed" });
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_f" })).toEqual({ status: "synced" });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, feb10))).available).toBe(0);

  put({ orderId, tenantId, subId: "sub_f", payId: "pay_f3", start: feb10, end: mar10 });
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_f" })).toEqual({ status: "synced" });
  expect((await database.withTenant(tenantId, (tx) => readWallet(tx, feb10))).available).toBe(300);
}, 30_000);
