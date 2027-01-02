import { expect, test } from "vitest";
import { createDodoRecords, signDodoWebhook } from "./dodo-records.ts";

const samplePayment = {
  payment_id: "pay_1",
  subscription_id: "sub_1",
  customer: { customer_id: "cus_1", email: "owner@example.com", name: "Owner" },
  total_amount: 1500,
  tax: 0,
  currency: "USD",
  status: "succeeded" as const,
  created_at: "2027-01-10T09:00:00.000Z",
  metadata: { order_id: "ord_1", tenant_id: "ten_1" },
  refunds: [],
  disputes: [],
};

test("reads stored payments, lists by subscription, and reports missing resources as 404", async () => {
  const records = createDodoRecords();
  records.payments.set("pay_1", samplePayment);
  expect(await records.readPayment("pay_1")).toEqual({ status: 200, body: samplePayment });
  expect((await records.readPayment("missing")).status).toBe(404);
  expect((await records.listPayments(new URLSearchParams({ subscription_id: "sub_1" }))).body).toEqual({
    items: [samplePayment],
  });
  expect((await records.listPayments(new URLSearchParams({ subscription_id: "other" }))).body).toEqual({
    items: [],
  });
});

test("supports failures, paused reads, and Standard Webhooks signing", async () => {
  const records = createDodoRecords();
  records.payments.set("pay_1", samplePayment);
  records.failures.set("/payments/pay_1", 503);
  expect((await records.readPayment("pay_1")).status).toBe(503);
  records.failures.clear();
  const release = records.pause("/payments/pay_1");
  let finished = false;
  const pending = (async () => {
    await records.readPayment("pay_1");
    finished = true;
  })();
  await Promise.resolve();
  expect(finished).toBe(false);
  release();
  await pending;
  expect(finished).toBe(true);
  const headers = signDodoWebhook('{"type":"payment.succeeded"}', {
    secret: `whsec_${Buffer.from("synthetic-key").toString("base64")}`,
    id: "msg_1",
    timestampSeconds: 1_700_000_000,
  });
  expect(headers["webhook-id"]).toBe("msg_1");
  expect(headers["webhook-timestamp"]).toBe("1700000000");
  expect(headers["webhook-signature"]).toMatch(/^v1,[A-Za-z0-9+/]{43}=$/u);
});
