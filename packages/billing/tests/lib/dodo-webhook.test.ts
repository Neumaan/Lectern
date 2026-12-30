import { expect, test } from "vitest";
import { parseDodoWebhookEvent } from "../../index.ts";

test("parses payment and subscription hints without keeping personal data", () => {
  expect(
    parseDodoWebhookEvent({
      type: "payment.succeeded",
      data: { payment_id: "pay_1", customer: { email: "buyer@example.com", name: "Buyer" } },
    }),
  ).toEqual({ kind: "payment", eventType: "payment.succeeded", paymentId: "pay_1" });
  expect(
    parseDodoWebhookEvent({
      type: "subscription.active",
      data: { subscription_id: "sub_1", customer: { email: "buyer@example.com" } },
    }),
  ).toEqual({ kind: "subscription", eventType: "subscription.active", subscriptionId: "sub_1" });
  expect(parseDodoWebhookEvent({ type: "license_key.created", data: {} })).toEqual({
    kind: "ignored",
    eventType: "license_key.created",
  });
  expect(parseDodoWebhookEvent({ type: "payment.succeeded", data: {} })).toBeUndefined();
  expect(parseDodoWebhookEvent("not-an-object")).toBeUndefined();
});
