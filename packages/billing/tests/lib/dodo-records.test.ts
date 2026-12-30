import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { createOperations } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";

const openAccount = provisionedAccounts();
const opsTenant = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000012");
const now = new Date("2027-01-10T09:00:00.000Z");

test("treats missing payments, unsafe IDs and email-only metadata as unknown purchases", async () => {
  const { database } = await openAccount(now);
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  dodo.records.payments.set("pay_email_only", {
    payment_id: "pay_email_only",
    subscription_id: null,
    customer: { customer_id: "cus_1", email: "buyer@example.com", name: "Buyer" },
    total_amount: 1500,
    tax: 0,
    currency: "USD",
    status: "succeeded",
    created_at: now.toISOString(),
    metadata: { email: "buyer@example.com" },
    refunds: [],
    disputes: [],
  });
  const ops = createOperations({
    database,
    operationsTenantId: opsTenant,
    dodo: dodo.options,
    deadlineMs: 5_000,
    now: () => now,
  });
  expect(await ops.syncPurchase({ kind: "payment", id: "missing" })).toEqual({
    status: "mismatch",
    kind: "unknown_purchase",
  });
  expect(await ops.syncPurchase({ kind: "subscription", id: "../bad" })).toEqual({
    status: "mismatch",
    kind: "unknown_purchase",
  });
  expect(await ops.syncPurchase({ kind: "payment", id: "pay_email_only" })).toEqual({
    status: "mismatch",
    kind: "unknown_purchase",
  });
});
