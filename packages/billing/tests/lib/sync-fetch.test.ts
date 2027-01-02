import { expect, test } from "vitest";
import { createOperations } from "../../index.ts";
import { putDodoPayment } from "../dodo-records-fixture.ts";
import { baseTime, defaultOpsTenantId, setupSyncEnv } from "./sync-fixture.ts";

const orphanMeta = {
  order_id: "0199f0c0-0000-7000-8000-999999999991",
  tenant_id: "0199f0c0-0000-7000-8000-999999999992",
};

test("syncPurchase records unknown_purchase for 404 records and missing orders", async () => {
  const { database, dodo, dodoOptions, clock } = await setupSyncEnv();
  const ops = createOperations({
    database,
    operationsTenantId: defaultOpsTenantId,
    dodo: dodoOptions,
    deadlineMs: dodoOptions.deadlineMs,
    now: clock.now,
  });
  putDodoPayment(dodo, {
    paymentId: "pay_orphan_order",
    subscriptionId: null,
    customer: { customer_id: "cus_orphan", email: "buyer@example.com", name: "Buyer" },
    productId: "pack-small",
    amount: 1000,
    status: "succeeded",
    createdAt: baseTime,
    metadata: orphanMeta,
  });
  const missingPayment = await ops.syncPurchase({ kind: "payment", id: "pay_missing_404" });
  const missingSub = await ops.syncPurchase({ kind: "subscription", id: "sub_missing_404" });
  const orphanOrder = await ops.syncPurchase({ kind: "payment", id: "pay_orphan_order" });
  expect([missingPayment, missingSub, orphanOrder]).toEqual([
    { status: "mismatch", kind: "unknown_purchase" },
    { status: "mismatch", kind: "unknown_purchase" },
    { status: "mismatch", kind: "unknown_purchase" },
  ]);
  const refs = ["pay_missing_404", "pay_orphan_order", "sub_missing_404"];
  const rows = await database.withTenant(defaultOpsTenantId, (tx) =>
    tx.execute(
      `SELECT kind, dodo_reference FROM app.billing_mismatches
        WHERE dodo_reference = ANY($1::text[])
        ORDER BY dodo_reference`,
      [refs],
    ),
  );
  expect(rows).toEqual(refs.map((dodo_reference) => ({ kind: "unknown_purchase", dodo_reference })));
}, 30_000);
