import { createHmac } from "node:crypto";
import { z } from "zod";
import { refuse, type DodoAnswer } from "./dodo-idempotency.ts";

export type FakeDodoPayment = {
  payment_id: string;
  subscription_id: string | null;
  product_cart?: { product_id: string; quantity: number }[];
  customer: { customer_id: string; email: string; name: string };
  total_amount: number;
  tax: number | null;
  currency: string;
  status:
    | "succeeded"
    | "failed"
    | "cancelled"
    | "processing"
    | "requires_customer_action"
    | "requires_payment_method";
  created_at: string;
  metadata: Record<string, string | number | boolean>;
  refunds: {
    refund_id: string;
    amount: number;
    status: "succeeded" | "pending" | "failed";
    is_partial: boolean;
  }[];
  disputes: { dispute_id: string; amount: string; dispute_status: string }[];
};

export type FakeDodoSubscription = {
  subscription_id: string;
  product_id: string;
  customer: { customer_id: string; email: string; name: string };
  status: "pending" | "active" | "on_hold" | "paused" | "cancelled" | "failed" | "expired" | "past_due";
  cancel_at_next_billing_date: boolean;
  previous_billing_date: string;
  next_billing_date: string;
  created_at: string;
  metadata: Record<string, string | number | boolean>;
};

/** Signs a payload according to the Standard Webhooks spec that Dodo uses. */
export function signDodoWebhook(
  body: string,
  { secret, id, timestampSeconds }: { secret: string; id: string; timestampSeconds: number },
) {
  const raw = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  const key = Buffer.from(raw, "base64");
  const digest = createHmac("sha256", key).update(`${id}.${timestampSeconds}.${body}`).digest("base64");
  return {
    "webhook-id": id,
    "webhook-timestamp": String(timestampSeconds),
    "webhook-signature": `v1,${digest}`,
  };
}

function createReadGate() {
  const failures = new Map<string, number>();
  const reads: string[] = [];
  const paused = new Map<string, Promise<void>>();
  const pause = (path: string) => {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    paused.set(path, promise);
    return () => {
      paused.delete(path);
      resolve(undefined);
    };
  };
  const check = async (path: string): Promise<DodoAnswer | undefined> => {
    reads.push(path);
    await paused.get(path);
    const failure = failures.get(path);
    return failure === undefined ? undefined : refuse(failure, "INTERNAL_SERVER_ERROR");
  };
  return { failures, reads, pause, check };
}

const patchSubSchema = z.object({
  status: z
    .enum(["pending", "active", "on_hold", "paused", "cancelled", "failed", "expired", "past_due"])
    .optional(),
  cancel_at_next_billing_date: z.boolean().optional(),
});

async function applySubscriptionPatch(
  gate: ReturnType<typeof createReadGate>,
  subscriptions: Map<string, FakeDodoSubscription>,
  id: string,
  body: string,
): Promise<DodoAnswer> {
  const failed = await gate.check(`/subscriptions/${id}`);
  if (failed !== undefined) return failed;
  const sub = subscriptions.get(id);
  if (sub === undefined) return refuse(404, "NOT_FOUND", "Item not found");
  const patch = patchSubSchema.safeParse(JSON.parse(body));
  if (!patch.success) return refuse(400, "INVALID_REQUEST", "Invalid subscription update");
  const updated: FakeDodoSubscription = {
    ...sub,
    ...(patch.data.status !== undefined && { status: patch.data.status }),
    ...(patch.data.cancel_at_next_billing_date !== undefined && {
      cancel_at_next_billing_date: patch.data.cancel_at_next_billing_date,
    }),
  };
  subscriptions.set(id, updated);
  return { status: 200, body: updated };
}

/**
 * In-memory subscriptions and payments matching Dodo's GET and PATCH endpoints.
 * Sources:
 * - https://docs.dodopayments.com/api-reference/subscriptions/get-subscriptions.md
 * - https://docs.dodopayments.com/api-reference/subscriptions/patch-subscriptions.md
 * - https://docs.dodopayments.com/api-reference/payments/get-payments.md
 * - https://docs.dodopayments.com/api-reference/payments/list-payments.md
 */
export function createDodoRecords() {
  const subscriptions = new Map<string, FakeDodoSubscription>();
  const payments = new Map<string, FakeDodoPayment>();
  const gate = createReadGate();

  const readOne = async <T>(path: string, map: Map<string, T>): Promise<DodoAnswer> => {
    const failed = await gate.check(path);
    if (failed !== undefined) return failed;
    const item = map.get(path.slice(path.lastIndexOf("/") + 1));
    return item ? { status: 200, body: item } : refuse(404, "NOT_FOUND", "Item not found");
  };
  const readSubscription = (id: string) => readOne(`/subscriptions/${id}`, subscriptions);
  const readPayment = (id: string) => readOne(`/payments/${id}`, payments);

  async function listPayments(query: URLSearchParams): Promise<DodoAnswer> {
    const subscriptionId = query.get("subscription_id");
    const path = subscriptionId ? `/payments?subscription_id=${subscriptionId}` : "/payments";
    const failed = await gate.check(path);
    if (failed !== undefined) return failed;
    const items = [...payments.values()].filter(
      (payment) => subscriptionId === null || payment.subscription_id === subscriptionId,
    );
    return { status: 200, body: { items } };
  }

  return {
    subscriptions,
    payments,
    failures: gate.failures,
    reads: gate.reads,
    pause: gate.pause,
    readSubscription,
    readPayment,
    listPayments,
    patchSubscription: (id: string, body: string) => applySubscriptionPatch(gate, subscriptions, id, body),
  };
}
