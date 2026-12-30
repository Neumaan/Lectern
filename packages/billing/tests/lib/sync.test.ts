import { listWebhookEvents } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import * as fc from "fast-check";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { addUtcMonths, createOperations, creditMonthEnd, creditMonthKey, readWallet } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const baseTime = new Date("2027-01-10T09:00:00.000Z");
const periodStart = "2027-01-10T09:00:00.000Z";
const periodEnd = "2027-02-10T09:00:00.000Z";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const openAccount = provisionedAccounts();

async function setup() {
  const { tenantId, database } = await openAccount(baseTime);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  let current = baseTime;
  const clock = {
    set: (date: Date) => {
      current = date;
    },
    now: () => current,
  };
  const ops = createOperations({
    database,
    operationsTenantId,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: clock.now,
  });
  const seedOrder = async (ownerId: string, requestKey: string, credits = 300) => {
    const [row] = await database.withTenant(tenantIdSchema.parse(ownerId), async (tx) => {
      await tx.execute(
        "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT (tenant_id) DO NOTHING",
      );
      return tx.execute(
        `INSERT INTO app.billing_orders (tenant_id, request_key, kind, offer_key, interval_months, usd_cents,
            tax_included, credits, dodo_product_id, settings_version, created_at, expires_at)
          VALUES (app.current_tenant_id(), $1, 'plan', 'starter', 1, 1500, false, $2, 'starter-1', 1,
            $3::timestamptz, $3::timestamptz + interval '1 hour')
          RETURNING id`,
        [requestKey, credits, baseTime],
      );
    });
    return String(row?.["id"]);
  };
  return { tenantId, database, dodo, clock, ops, seedOrder };
}

function seedPurchase(
  dodo: Awaited<ReturnType<typeof startDodo>>,
  { orderId, tenantId, subId, payId }: { orderId: string; tenantId: string; subId: string; payId: string },
) {
  const metadata = { order_id: orderId, tenant_id: tenantId };
  const customer = { customer_id: `cus_${subId}`, email: "buyer@example.com", name: "Buyer" };
  dodo.records.subscriptions.set(subId, {
    subscription_id: subId,
    product_id: "starter-1",
    customer,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: periodStart,
    next_billing_date: periodEnd,
    created_at: periodStart,
    metadata,
  });
  dodo.records.payments.set(payId, {
    payment_id: payId,
    subscription_id: subId,
    customer,
    total_amount: 1500,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    created_at: periodStart,
    metadata,
    refunds: [],
    disputes: [],
  });
}

test("clamps credit months on 29th, 30th, 31st and leap years", () => {
  const jan31 = new Date("2027-01-31T10:00:00.000Z");
  expect(addUtcMonths(jan31, 1).toISOString()).toBe("2027-02-28T10:00:00.000Z");
  expect(addUtcMonths(jan31, 2).toISOString()).toBe("2027-03-31T10:00:00.000Z");
  const leap = new Date("2028-01-31T10:00:00.000Z");
  expect(addUtcMonths(leap, 1).toISOString()).toBe("2028-02-29T10:00:00.000Z");
  expect(creditMonthKey(jan31)).toBe("2027-01-31");
  expect(creditMonthEnd(jan31, 0, new Date("2028-01-31T10:00:00.000Z")).toISOString()).toBe(
    "2027-02-28T10:00:00.000Z",
  );
});

test("any order and repeat count of payment and subscription syncs grants credits once", async () => {
  const { tenantId, database, dodo, ops, seedOrder } = await setup();
  const orderId = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000101");
  seedPurchase(dodo, { orderId, tenantId, subId: "sub_prop", payId: "pay_prop" });

  await fc.assert(
    fc.property(
      fc.array(fc.constantFrom<"payment" | "subscription">("payment", "subscription"), {
        minLength: 1,
        maxLength: 8,
      }),
      async (targets) => {
        for (const kind of targets) {
          const id = kind === "payment" ? "pay_prop" : "sub_prop";
          expect(await ops.syncPurchase({ kind, id })).toEqual({ status: "synced" });
        }
        const wallet = await database.withTenant(tenantId, (tx) => readWallet(tx, baseTime));
        expect(wallet.available).toBe(300);
        const [grants, entries, terms] = await database.withTenant(tenantId, (tx) =>
          Promise.all([
            tx.execute("SELECT COUNT(*)::int AS n FROM app.credit_grants"),
            tx.execute("SELECT COUNT(*)::int AS n FROM app.credit_entries"),
            tx.execute("SELECT COUNT(*)::int AS n FROM app.subscription_terms"),
          ]),
        );
        expect([grants[0]?.["n"], entries[0]?.["n"], terms[0]?.["n"]]).toEqual([1, 1, 1]);
      },
    ),
    { numRuns: 10 },
  );
}, 30_000);

test("a slow older read never undoes a newer read", async () => {
  const { tenantId, database, dodo, clock, ops, seedOrder } = await setup();
  const orderId = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000102");
  seedPurchase(dodo, { orderId, tenantId, subId: "sub_race", payId: "pay_race" });
  const sub = dodo.records.subscriptions.get("sub_race");
  if (sub === undefined) throw new Error("Expected seeded subscription sub_race");

  const releaseSlow = dodo.records.pause("/subscriptions/sub_race");
  clock.set(new Date("2027-01-10T09:00:01.000Z"));
  const slow = ops.syncPurchase({ kind: "subscription", id: "sub_race" });
  await Promise.resolve();

  // Newer read arrives and completes while the older one is still in flight.
  releaseSlow();
  dodo.records.subscriptions.set("sub_race", { ...sub, status: "cancelled", cancel_at_next_billing_date: true });
  clock.set(new Date("2027-01-10T09:00:05.000Z"));
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_race" })).toEqual({ status: "synced" });

  // Now simulate an older read started before 09:00:05 returning stale 'active' state.
  dodo.records.subscriptions.set("sub_race", { ...sub, status: "active", cancel_at_next_billing_date: false });
  clock.set(new Date("2027-01-10T09:00:02.000Z"));
  expect(await ops.syncPurchase({ kind: "subscription", id: "sub_race" })).toEqual({ status: "stale" });

  await slow;
  const [row] = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT dodo_status, cancel_at_period_end FROM app.subscriptions"),
  );
  expect(row).toEqual({ dodo_status: "cancelled", cancel_at_period_end: true });
}, 30_000);

test("a second paid checkout grants nothing and is recorded as a mismatch", async () => {
  const { tenantId, database, dodo, ops, seedOrder } = await setup();
  const order1 = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000201", 300);
  const order2 = await seedOrder(tenantId, "0199f0c0-0000-7000-8000-000000000202", 750);
  seedPurchase(dodo, { orderId: order1, tenantId, subId: "sub_first", payId: "pay_first" });
  seedPurchase(dodo, { orderId: order2, tenantId, subId: "sub_second", payId: "pay_second" });

  expect(await ops.syncPurchase({ kind: "payment", id: "pay_first" })).toEqual({ status: "synced" });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_second" })).toEqual({
    status: "mismatch",
    kind: "second_subscription",
  });

  const wallet = await database.withTenant(tenantId, (tx) => readWallet(tx, baseTime));
  expect(wallet.available).toBe(300);
  const mismatches = await database.withTenant(operationsTenantId, (tx) =>
    tx.execute("SELECT kind, dodo_reference, account_tenant_id FROM app.billing_mismatches"),
  );
  expect(mismatches).toEqual([
    { kind: "second_subscription", dodo_reference: "sub_second", account_tenant_id: tenantId },
  ]);
  const subs = await database.withTenant(tenantId, (tx) =>
    tx.execute("SELECT dodo_subscription_id FROM app.subscriptions"),
  );
  expect(subs).toEqual([{ dodo_subscription_id: "sub_first" }]);
}, 30_000);

test("unknown purchase records mismatch and webhook event once without personal data", async () => {
  const { database, ops } = await setup();
  const result = await ops.syncPurchase(
    { kind: "payment", id: "pay_unknown" },
    { eventId: "evt_unknown", eventType: "payment.succeeded", payloadHash: "a".repeat(64) },
  );
  expect(result).toEqual({ status: "mismatch", kind: "unknown_purchase" });
  const events = await database.withTenant(operationsTenantId, (tx) =>
    listWebhookEvents(tx, operationsTenantId, "dodo"),
  );
  expect(events.map((e) => ({ eventId: e.eventId, payload: e.payload }))).toEqual([
    { eventId: "evt_unknown", payload: { kind: "unknown_purchase" } },
  ]);
}, 30_000);
