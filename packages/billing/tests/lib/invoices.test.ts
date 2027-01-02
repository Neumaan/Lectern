import { ValidationFailure } from "@acme/errors";
import { expect, test } from "vitest";
import { listInvoices, readPaymentForInvoice } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import {
  at,
  baseTime,
  seedOrder,
  seedPayment,
  seedSubscriptionTerm,
  type InvoiceAccount,
} from "./invoices-fixture.ts";

const addAccount = provisionedAccounts();

async function seedPlanInvoiceFixture(account: InvoiceAccount) {
  const planOrderId = await seedOrder(account, {
    requestKey: "0199f0c0-0000-4000-8000-000000000001",
    kind: "plan",
    offerKey: "starter",
    intervalMonths: 1,
    usdCents: 1_500,
    credits: 300,
    productId: "pdt_secret_plan",
    sessionId: "cks_secret_1",
    checkoutUrl: "https://checkout.dodopayments.com/session/cks_secret_1",
    createdAt: at(40),
  });
  await seedPayment(account, {
    paymentId: "pay_plan_1",
    orderId: planOrderId,
    subscriptionId: "sub_secret_1",
    totalCents: 1_650,
    taxCents: 150,
    status: "succeeded",
    chargedAt: at(40),
  });
  await seedSubscriptionTerm(account, {
    orderId: planOrderId,
    subscriptionId: "sub_secret_1",
    paymentId: "pay_plan_1",
    planKey: "pro",
    intervalMonths: 12,
    usdCents: 14_400,
    monthlyCredits: 1_000,
    productId: "pdt_secret_pro",
    startsAt: at(40),
    endsAt: new Date(baseTime.getTime() + 365 * 86_400_000),
  });
}

async function seedPackInvoiceFixtures(account: InvoiceAccount) {
  const packOrderId = await seedOrder(account, {
    requestKey: "0199f0c0-0000-4000-8000-000000000002",
    kind: "pack",
    offerKey: "small",
    validDays: 365,
    usdCents: 600,
    credits: 100,
    productId: "pdt_secret_pack",
    createdAt: at(30),
  });
  const payments = [
    {
      paymentId: "pay_pack_partial",
      taxCents: 0,
      status: "succeeded",
      refundStatus: "partial" as const,
      disputeStatus: "dispute_opened",
      chargedAt: at(30),
    },
    { paymentId: "pay_pack_full", status: "succeeded", refundStatus: "full" as const, chargedAt: at(20) },
    { paymentId: "pay_failed", status: "failed", chargedAt: at(10) },
    { paymentId: "pay_pending", status: "processing", chargedAt: at(5) },
  ];
  for (const payment of payments) {
    await seedPayment(account, { ...payment, orderId: packOrderId, totalCents: 600 });
  }
}

const packInvoiceBase = { item: { kind: "pack", key: "small" }, totalCents: 600, currency: "USD" };
const packEntry = (id: string, mins: number, extra: Record<string, unknown>) => ({
  id,
  date: at(mins).toISOString(),
  ...packInvoiceBase,
  taxCents: null,
  ...extra,
});

function expectedMixedEntries() {
  return [
    packEntry("pay_pending", 5, { status: "pending", canDownloadInvoice: false }),
    packEntry("pay_failed", 10, { status: "failed", canDownloadInvoice: false }),
    packEntry("pay_pack_full", 20, { status: "refunded", refundStatus: "full", canDownloadInvoice: true }),
    packEntry("pay_pack_partial", 30, {
      taxCents: 0,
      status: "partially_refunded",
      refundStatus: "partial",
      disputeStatus: "dispute_opened",
      canDownloadInvoice: true,
    }),
    {
      id: "pay_plan_1",
      date: at(40).toISOString(),
      item: { kind: "plan", key: "pro", intervalMonths: 12 },
      totalCents: 1_650,
      taxCents: 150,
      currency: "USD",
      status: "paid",
      canDownloadInvoice: true,
    },
  ];
}

test("lists payments and refunds with date, item, amount, status, and no Dodo links or secrets", async () => {
  const account = await addAccount(baseTime);
  await seedPlanInvoiceFixture(account);
  await seedPackInvoiceFixtures(account);
  const page = await listInvoices(account.database, account.tenantId);
  expect(page.next).toBeUndefined();
  expect(page.entries).toEqual(expectedMixedEntries());
  const serialized = JSON.stringify(page).toLowerCase();
  for (const forbidden of ["dodo", "checkout", "pdt_secret", "cks_secret", "sub_secret", "email"]) {
    expect(serialized).not.toContain(forbidden);
  }
});

test("paginates deterministically across tied timestamps and handles empty accounts", async () => {
  const empty = await addAccount(baseTime);
  expect(await listInvoices(empty.database, empty.tenantId)).toEqual({ entries: [] });
  const account = await addAccount(baseTime);
  const orderId = await seedOrder(account, {
    requestKey: "0199f0c0-0000-4000-8000-000000000010",
    kind: "pack",
    offerKey: "medium",
    validDays: 365,
    usdCents: 1_200,
    credits: 250,
    productId: "pdt_medium",
    createdAt: at(10),
  });
  for (const id of ["pay_tie_a", "pay_tie_b", "pay_tie_c"]) {
    await seedPayment(account, {
      paymentId: id,
      orderId,
      totalCents: 1_200,
      status: "succeeded",
      chargedAt: at(10),
    });
  }
  const first = await listInvoices(account.database, account.tenantId, { limit: 2 });
  expect(first.entries.map((entry) => entry.id)).toEqual(["pay_tie_c", "pay_tie_b"]);
  expect(first.next).toBe("pay_tie_b");
  const second = await listInvoices(account.database, account.tenantId, { limit: 2, before: first.next });
  expect(second.entries.map((entry) => entry.id)).toEqual(["pay_tie_a"]);
  expect(second.next).toBeUndefined();
  await expect(listInvoices(account.database, account.tenantId, { limit: 0 })).rejects.toBeInstanceOf(
    ValidationFailure,
  );
  await expect(listInvoices(account.database, account.tenantId, { limit: 101 })).rejects.toBeInstanceOf(
    ValidationFailure,
  );
  await expect(listInvoices(account.database, account.tenantId, { before: "../bad" })).rejects.toBeInstanceOf(
    ValidationFailure,
  );
});

test("isolates tenants for both listInvoices and readPaymentForInvoice", async () => {
  const first = await addAccount(baseTime);
  const second = await addAccount(baseTime);
  const orderId = await seedOrder(second, {
    requestKey: "0199f0c0-0000-4000-8000-000000000020",
    kind: "pack",
    offerKey: "large",
    validDays: 365,
    usdCents: 2_400,
    credits: 600,
    productId: "pdt_large",
    createdAt: at(15),
  });
  await seedPayment(second, {
    paymentId: "pay_owner_b",
    orderId,
    totalCents: 2_400,
    status: "succeeded",
    chargedAt: at(15),
  });
  expect(await listInvoices(first.database, first.tenantId)).toEqual({ entries: [] });
  expect(await readPaymentForInvoice(first.database, first.tenantId, "pay_owner_b")).toBeUndefined();
  expect(await readPaymentForInvoice(first.database, first.tenantId, "pay_does_not_exist")).toBeUndefined();
  expect(await readPaymentForInvoice(first.database, first.tenantId, "../pay_owner_b")).toBeUndefined();
  expect(await readPaymentForInvoice(second.database, second.tenantId, "pay_owner_b")).toEqual({
    paymentId: "pay_owner_b",
    status: "paid",
    canDownloadInvoice: true,
  });
});
