import { z } from "zod";

export type DodoEventHint =
  | { kind: "payment"; eventType: string; paymentId: string }
  | { kind: "subscription"; eventType: string; subscriptionId: string }
  | { kind: "ignored"; eventType: string };

const envelopeSchema = z.object({
  type: z.string().min(1).max(128),
  data: z.record(z.string(), z.unknown()),
});

const stringId = z.string().min(1).max(200);

const paymentEvents = new Set([
  "payment.succeeded",
  "payment.failed",
  "payment.processing",
  "payment.cancelled",
  "refund.succeeded",
  "refund.failed",
  "dispute.opened",
  "dispute.expired",
  "dispute.accepted",
  "dispute.cancelled",
  "dispute.challenged",
  "dispute.won",
  "dispute.lost",
]);

const subscriptionEvents = new Set([
  "subscription.active",
  "subscription.updated",
  "subscription.on_hold",
  "subscription.paused",
  "subscription.renewed",
  "subscription.plan_changed",
  "subscription.cancelled",
  "subscription.failed",
  "subscription.expired",
]);

/**
 * Extracts only the resource ID and event type from a verified Dodo webhook body.
 * Email, name, address and the rest of the payload are discarded immediately.
 */
export function parseDodoWebhookEvent(rawBody: unknown): DodoEventHint | undefined {
  const parsed = envelopeSchema.safeParse(rawBody);
  if (!parsed.success) return undefined;
  const { type, data } = parsed.data;
  if (paymentEvents.has(type)) {
    const id = stringId.safeParse(data["payment_id"]);
    if (!id.success) return undefined;
    return { kind: "payment", eventType: type, paymentId: id.data };
  }
  if (subscriptionEvents.has(type)) {
    const id = stringId.safeParse(data["subscription_id"]);
    if (!id.success) return undefined;
    return { kind: "subscription", eventType: type, subscriptionId: id.data };
  }
  return { kind: "ignored", eventType: type };
}
