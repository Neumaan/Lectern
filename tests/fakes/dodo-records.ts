import { createHmac } from "node:crypto";
import { z } from "zod";
import { createPauseGate } from "./dodo-checkout.ts";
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
  const { pause, wait } = createPauseGate();
  const check = async (path: string): Promise<DodoAnswer | undefined> => {
    reads.push(path);
    await wait(path);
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

const updatePaymentMethodSchema = z.strictObject({
  type: z.literal("new"),
  return_url: z.url(),
  allowed_payment_method_types: z.array(z.enum(["card"])).optional(),
});

type RecordedPaymentMethodUpdate = {
  subscriptionId: string;
  idempotencyKey: string | undefined;
  returnUrl: string;
  paymentLink: string;
  paymentId: string | null;
};

type PaymentMethodUpdateState = {
  gate: ReturnType<typeof createReadGate>;
  subscriptions: Map<string, FakeDodoSubscription>;
  updates: RecordedPaymentMethodUpdate[];
  checkoutOrigin: string;
};

async function applyPaymentMethodUpdate(
  state: PaymentMethodUpdateState,
  id: string,
  idempotencyKey: string | undefined,
  body: string,
): Promise<DodoAnswer> {
  const failed = await state.gate.check(`/subscriptions/${id}/update-payment-method`);
  if (failed !== undefined) return failed;
  const sub = state.subscriptions.get(id);
  if (sub === undefined) return refuse(404, "NOT_FOUND", "Item not found");
  if (sub.status === "cancelled" || sub.status === "expired") {
    return refuse(422, "INVALID_REQUEST", "Cannot update payment method for an ended subscription");
  }
  const parsed = updatePaymentMethodSchema.safeParse(JSON.parse(body));
  if (!parsed.success) return refuse(400, "INVALID_REQUEST", "Invalid payment method update request");
  const seq = state.updates.length + 1;
  const paymentLink = `${state.checkoutOrigin}/update-payment-method/pmu_${seq}`;
  const paymentId = sub.status === "on_hold" || sub.status === "past_due" ? `pay_retry_${seq}` : null;
  state.updates.push({
    subscriptionId: id,
    idempotencyKey,
    returnUrl: parsed.data.return_url,
    paymentLink,
    paymentId,
  });
  return { status: 200, body: { payment_id: paymentId, payment_link: paymentLink, client_secret: null } };
}

function createPaymentListHelpers(
  gate: ReturnType<typeof createReadGate>,
  payments: Map<string, FakeDodoPayment>,
) {
  async function listPaymentIds(path: string, keep: (payment: FakeDodoPayment) => boolean) {
    const failed = await gate.check(path);
    if (failed !== undefined) return failed;
    const items = [...payments.values()].filter(keep).map((p) => ({ payment_id: p.payment_id }));
    return { status: 200, body: { items } };
  }
  async function listPayments(query: URLSearchParams): Promise<DodoAnswer> {
    const subscriptionId = query.get("subscription_id");
    const customerId = query.get("customer_id");
    const filter = subscriptionId
      ? `subscription_id=${subscriptionId}`
      : customerId
        ? `customer_id=${customerId}`
        : "";
    const failed = await gate.check(filter ? `/payments?${filter}` : "/payments");
    if (failed !== undefined) return failed;
    const items = [...payments.values()].filter(
      (p) =>
        (subscriptionId === null || p.subscription_id === subscriptionId) &&
        (customerId === null || p.customer.customer_id === customerId),
    );
    return { status: 200, body: { items } };
  }
  return {
    listPayments,
    listRefunds: () => listPaymentIds("/refunds", (p) => p.refunds.length > 0),
    listDisputes: () => listPaymentIds("/disputes", (p) => p.disputes.length > 0),
  };
}

function createInvoiceHelpers(gate: ReturnType<typeof createReadGate>, payments: Map<string, FakeDodoPayment>) {
  const invoicePdfBytes = (id: string) =>
    Buffer.from(`%PDF-1.4\n% invoice ${id}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`, "utf8");
  async function readInvoicePdf(id: string): Promise<DodoAnswer> {
    const failed = await gate.check(`/invoices/payments/${id}`);
    if (failed !== undefined) return failed;
    if (!payments.has(id)) return refuse(404, "NOT_FOUND", "Item not found");
    return {
      status: 200,
      body: {},
      headers: { "content-type": "application/pdf" },
      rawBody: invoicePdfBytes(id),
    };
  }
  return { readInvoicePdf };
}

/**
 * In-memory subscriptions and payments matching Dodo's GET, PATCH, and update-payment-method endpoints.
 * Sources:
 * - https://docs.dodopayments.com/api-reference/subscriptions/get-subscriptions.md
 * - https://docs.dodopayments.com/api-reference/subscriptions/patch-subscriptions.md
 * - https://docs.dodopayments.com/api-reference/subscriptions/update-payment-method.md
 * - https://docs.dodopayments.com/api-reference/payments/get-payments.md
 * - https://docs.dodopayments.com/api-reference/payments/list-payments.md
 */
export function createDodoRecords(checkoutOrigin = "https://checkout.dodopayments.com") {
  const subscriptions = new Map<string, FakeDodoSubscription>();
  const payments = new Map<string, FakeDodoPayment>();
  const paymentMethodUpdates: RecordedPaymentMethodUpdate[] = [];
  const gate = createReadGate();
  const readOne = async <T>(path: string, map: Map<string, T>): Promise<DodoAnswer> => {
    const failed = await gate.check(path);
    if (failed !== undefined) return failed;
    const item = map.get(path.slice(path.lastIndexOf("/") + 1));
    return item ? { status: 200, body: item } : refuse(404, "NOT_FOUND", "Item not found");
  };
  const updateState = { gate, subscriptions, updates: paymentMethodUpdates, checkoutOrigin };
  const { listPayments, listRefunds, listDisputes } = createPaymentListHelpers(gate, payments);
  const { readInvoicePdf } = createInvoiceHelpers(gate, payments);
  return {
    subscriptions,
    payments,
    paymentMethodUpdates,
    failures: gate.failures,
    reads: gate.reads,
    pause: gate.pause,
    readSubscription: (id: string) => readOne(`/subscriptions/${id}`, subscriptions),
    readPayment: (id: string) => readOne(`/payments/${id}`, payments),
    readInvoicePdf,
    listPayments,
    listRefunds,
    listDisputes,
    updatePaymentMethod: (id: string, key: string | undefined, body: string) =>
      applyPaymentMethodUpdate(updateState, id, key, body),
    patchSubscription: (id: string, body: string) => applySubscriptionPatch(gate, subscriptions, id, body),
  };
}
