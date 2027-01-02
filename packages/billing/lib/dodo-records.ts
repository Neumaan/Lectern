import { UpstreamFailure, ValidationFailure } from "@acme/errors";
import { z } from "zod";
import { changeDodo, readDodo, requestDodo, type DodoSettings } from "./dodo-client.ts";

const metadataSchema = z.record(z.string(), z.unknown()).default({});

const orderReferenceSchema = z.object({
  order_id: z.uuid(),
  tenant_id: z.uuid(),
});

export type OrderReference = { orderId: string; tenantId: string };

/** Extracts only validated `{ order_id, tenant_id }` references from Dodo metadata. Never reads email. */
function parseOrderReference(metadata: Record<string, unknown>): OrderReference | undefined {
  const parsed = orderReferenceSchema.safeParse(metadata);
  if (!parsed.success) return undefined;
  return { orderId: parsed.data.order_id, tenantId: parsed.data.tenant_id };
}

const refundSchema = z.object({
  status: z.string(),
  is_partial: z.boolean().optional(),
});

const disputeSchema = z.object({
  dispute_status: z.string(),
});

const productCartItemSchema = z.object({
  product_id: z.string().min(1).max(255),
});

// Source: https://docs.dodopayments.com/api-reference/payments/get-payments.md
const dodoPaymentSchema = z
  .object({
    payment_id: z.string().min(1).max(200),
    subscription_id: z.string().min(1).max(200).nullish(),
    product_cart: z.array(productCartItemSchema).optional(),
    total_amount: z.int().min(0),
    tax: z.int().min(0).nullish(),
    currency: z.string().length(3),
    status: z.string().min(1).max(64).nullable(),
    created_at: z.iso.datetime({ offset: true }),
    metadata: metadataSchema,
    refunds: z.array(refundSchema).optional(),
    disputes: z.array(disputeSchema).optional(),
  })
  .transform((payment) => ({
    paymentId: payment.payment_id,
    subscriptionId: payment.subscription_id ?? undefined,
    productId: payment.product_cart?.[0]?.product_id,
    totalCents: payment.total_amount,
    taxCents: payment.tax ?? null,
    currency: payment.currency.toUpperCase(),
    status: payment.status ?? "unknown",
    chargedAt: new Date(payment.created_at),
    reference: parseOrderReference(payment.metadata),
    refunds: payment.refunds ?? [],
    disputes: payment.disputes ?? [],
  }));

export type DodoPayment = z.infer<typeof dodoPaymentSchema>;

// Source: https://docs.dodopayments.com/api-reference/subscriptions/get-subscriptions.md
const dodoSubscriptionSchema = z
  .object({
    subscription_id: z.string().min(1).max(200),
    product_id: z.string().min(1).max(255),
    status: z.string().min(1).max(64),
    cancel_at_next_billing_date: z.boolean(),
    previous_billing_date: z.iso.datetime({ offset: true }).nullish(),
    next_billing_date: z.iso.datetime({ offset: true }).nullish(),
    created_at: z.iso.datetime({ offset: true }),
    metadata: metadataSchema,
  })
  .transform((sub) => ({
    subscriptionId: sub.subscription_id,
    productId: sub.product_id,
    status: sub.status,
    cancelAtPeriodEnd: sub.cancel_at_next_billing_date,
    periodStart: sub.previous_billing_date ? new Date(sub.previous_billing_date) : undefined,
    periodEnd: sub.next_billing_date ? new Date(sub.next_billing_date) : undefined,
    createdAt: new Date(sub.created_at),
    reference: parseOrderReference(sub.metadata),
  }));

export type DodoSubscription = z.infer<typeof dodoSubscriptionSchema>;

const paymentListSchema = z.object({
  items: z.array(dodoPaymentSchema),
});

export const safeDodoId = (id: string) => /^[\w-]+$/u.test(id);

export function assertSafeSubscriptionId(subscriptionId: string): void {
  if (!safeDodoId(subscriptionId)) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["subscriptionId"] });
  }
}

export function isDodoOriginUrl(checkoutOrigin: string) {
  const { origin } = new URL(checkoutOrigin);
  return (value: string) => {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === origin;
  };
}

async function readOrMissing<T>(
  dodo: DodoSettings,
  path: `/${string}`,
  schema: Pick<z.ZodType<T>, "safeParse">,
  signal: AbortSignal,
): Promise<T | undefined> {
  const result = await requestDodo(dodo, { path, schema, signal });
  if (result.isOk()) return result.value;
  if (result.error.code === "UPSTREAM_ERROR" && result.error.status === 404) return undefined;
  throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
}

export function readDodoPayment(dodo: DodoSettings, paymentId: string, signal: AbortSignal) {
  if (!safeDodoId(paymentId)) return Promise.resolve(undefined);
  return readOrMissing(dodo, `/payments/${paymentId}`, dodoPaymentSchema, signal);
}

export function readDodoSubscription(dodo: DodoSettings, subscriptionId: string, signal: AbortSignal) {
  if (!safeDodoId(subscriptionId)) return Promise.resolve(undefined);
  return readOrMissing(dodo, `/subscriptions/${subscriptionId}`, dodoSubscriptionSchema, signal);
}

export async function readSubscriptionPayments(
  dodo: DodoSettings,
  subscriptionId: string,
  signal: AbortSignal,
): Promise<DodoPayment[]> {
  if (!safeDodoId(subscriptionId)) return [];
  const query = encodeURIComponent(subscriptionId);
  const page = await readDodo(dodo, {
    path: `/payments?subscription_id=${query}`,
    schema: paymentListSchema,
    signal,
  });
  return page.items;
}

export async function listCustomerPayments(
  dodo: DodoSettings,
  customerId: string,
  signal: AbortSignal,
): Promise<DodoPayment[]> {
  if (!safeDodoId(customerId)) return [];
  const query = encodeURIComponent(customerId);
  const page = await readDodo(dodo, {
    path: `/payments?customer_id=${query}`,
    schema: paymentListSchema,
    signal,
  });
  return page.items;
}

/** Source: https://docs.dodopayments.com/api-reference/subscriptions/patch-subscriptions.md */
export async function cancelDodoSubscription(
  dodo: DodoSettings,
  subscriptionId: string,
  idempotencyKey: string,
  signal: AbortSignal,
): Promise<boolean> {
  assertSafeSubscriptionId(subscriptionId);
  const confirmed = await changeDodo(dodo, {
    method: "PATCH",
    path: `/subscriptions/${subscriptionId}`,
    json: { status: "cancelled" },
    idempotencyKey,
    schema: z.object({ subscription_id: z.string() }),
    signal,
  });
  return confirmed !== undefined;
}

function paymentMethodUpdateSchema(checkoutOrigin: string) {
  return z
    .object({
      payment_link: z.url({ abort: true }).max(2_048).refine(isDodoOriginUrl(checkoutOrigin)),
      payment_id: z.string().min(1).max(200).nullish(),
    })
    .transform((result) => ({ url: result.payment_link, paymentId: result.payment_id ?? undefined }));
}

/**
 * Asks Dodo for a hosted page where the owner replaces their card and returns to `returnUrl`.
 * Source: https://docs.dodopayments.com/api-reference/subscriptions/update-payment-method.md
 */
export function requestPaymentMethodUpdate(
  dodo: DodoSettings,
  {
    subscriptionId,
    returnUrl,
    idempotencyKey,
  }: { subscriptionId: string; returnUrl: string; idempotencyKey: string },
) {
  assertSafeSubscriptionId(subscriptionId);
  return changeDodo(dodo, {
    method: "POST",
    path: `/subscriptions/${subscriptionId}/update-payment-method`,
    json: { type: "new", return_url: returnUrl, allowed_payment_method_types: ["card"] },
    idempotencyKey,
    schema: paymentMethodUpdateSchema(dodo.checkoutOrigin),
  });
}

/** Source: https://docs.dodopayments.com/api-reference/subscriptions/patch-subscriptions.md */
export async function setDodoCancelAtPeriodEnd(
  dodo: DodoSettings,
  target: { subscriptionId: string; cancelAtPeriodEnd: boolean; idempotencyKey: string },
  signal: AbortSignal,
): Promise<boolean> {
  assertSafeSubscriptionId(target.subscriptionId);
  const confirmed = await changeDodo(dodo, {
    method: "PATCH",
    path: `/subscriptions/${target.subscriptionId}`,
    json: { cancel_at_next_billing_date: target.cancelAtPeriodEnd },
    idempotencyKey: target.idempotencyKey,
    schema: z.object({ subscription_id: z.string(), cancel_at_next_billing_date: z.boolean() }),
    signal,
  });
  return confirmed !== undefined && confirmed.cancel_at_next_billing_date === target.cancelAtPeriodEnd;
}
