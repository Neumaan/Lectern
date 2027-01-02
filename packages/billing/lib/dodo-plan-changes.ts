import { UpstreamFailure } from "@acme/errors";
import { safeFetch } from "@acme/http";
import { z } from "zod";
import { requestDodo, type DodoSettings } from "./dodo-client.ts";
import {
  assertSafeSubscriptionId,
  isDodoOriginUrl,
  readDodoPayment,
  readSubscriptionPayments,
  type DodoPayment,
} from "./dodo-records.ts";

export type DodoProrationBillingMode = "full_immediately" | "prorated_immediately_keep_cycle";

export type DodoChangePlanOutcome =
  | { kind: "succeeded"; paymentId?: string }
  | { kind: "action_required"; url: string; paymentId?: string }
  | { kind: "payment_failed" };

// Source: https://docs.dodopayments.com/developer-resources/subscription-upgrade-downgrade
// Exact response shapes must be confirmed against Dodo test mode in Ticket 01.
const dodoPreviewResponseSchema = z.object({
  immediate_charge: z.object({
    summary: z.object({
      total_amount: z.int().min(0),
      tax: z.int().min(0).nullish(),
      currency: z.string().length(3),
    }),
  }),
  new_plan: z.object({ next_billing_date: z.iso.datetime({ offset: true }).nullish() }).optional(),
  next_billing_date: z.iso.datetime({ offset: true }).nullish(),
});

const dodoChangePlanResponseSchema = z.object({
  subscription_id: z.string().min(1).max(200).optional(),
  payment_id: z.string().min(1).max(200).nullish(),
  payment_link: z.string().min(1).max(2_048).nullish(),
  status: z.string().min(1).max(64).nullish(),
});

const dodoScheduledChangeSchema = z.object({
  subscription_id: z.string().min(1).max(200).optional(),
  status: z.string().min(1).max(64).nullish(),
});

const failedChangeStatuses = new Set(["failed", "requires_payment_method", "cancelled"]);

function parseDodoPaymentLink(value: string, checkoutOrigin: string): string {
  const parsed = z.url({ abort: true }).max(2_048).refine(isDodoOriginUrl(checkoutOrigin)).safeParse(value);
  if (!parsed.success) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: false });
  return parsed.data;
}

function parseChangePlanOutcome(
  response: z.infer<typeof dodoChangePlanResponseSchema>,
  checkoutOrigin: string,
): DodoChangePlanOutcome {
  const paymentId = response.payment_id ?? undefined;
  if (response.status !== null && response.status !== undefined && failedChangeStatuses.has(response.status)) {
    return { kind: "payment_failed" };
  }
  if (response.payment_link !== null && response.payment_link !== undefined) {
    const url = parseDodoPaymentLink(response.payment_link, checkoutOrigin);
    return { kind: "action_required", url, ...(paymentId !== undefined ? { paymentId } : {}) };
  }
  return { kind: "succeeded", ...(paymentId !== undefined ? { paymentId } : {}) };
}

/**
 * Calls Dodo's plan-change preview endpoint for either immediate monthly or prorated annual upgrades.
 * Endpoint and response shape must be confirmed against Dodo test mode in Ticket 01.
 */
export async function callDodoChangePlanPreview(
  dodo: DodoSettings,
  input: {
    subscriptionId: string;
    productId: string;
    prorationBillingMode: DodoProrationBillingMode;
    fallbackRenewalDate?: Date | undefined;
  },
  signal: AbortSignal,
): Promise<{ chargeCents: number; taxCents: number; totalCents: number; newRenewalDate: string | undefined }> {
  assertSafeSubscriptionId(input.subscriptionId);
  const result = await requestDodo(dodo, {
    method: "POST",
    path: `/subscriptions/${input.subscriptionId}/change-plan/preview`,
    json: {
      product_id: input.productId,
      quantity: 1,
      proration_billing_mode: input.prorationBillingMode,
    },
    idempotencyKey: crypto.randomUUID(),
    schema: dodoPreviewResponseSchema,
    signal,
  });
  if (result.isErr()) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  const summary = result.value.immediate_charge.summary;
  const taxCents = summary.tax ?? 0;
  if (summary.currency.toUpperCase() !== "USD" || taxCents > summary.total_amount) {
    throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: false });
  }
  const renewalRaw = result.value.new_plan?.next_billing_date ?? result.value.next_billing_date;
  return {
    chargeCents: summary.total_amount - taxCents,
    taxCents,
    totalCents: summary.total_amount,
    newRenewalDate: renewalRaw ?? input.fallbackRenewalDate?.toISOString(),
  };
}

/**
 * Calls Dodo's plan-change endpoint with `on_payment_failure: "prevent_change"`.
 * Exact error codes and 3DS fields must be confirmed against Dodo test mode in Ticket 01.
 */
export async function callDodoChangePlan(
  dodo: DodoSettings,
  input: {
    subscriptionId: string;
    productId: string;
    idempotencyKey: string;
    prorationBillingMode: DodoProrationBillingMode;
  },
  signal: AbortSignal,
): Promise<DodoChangePlanOutcome> {
  assertSafeSubscriptionId(input.subscriptionId);
  const result = await requestDodo(dodo, {
    method: "POST",
    path: `/subscriptions/${input.subscriptionId}/change-plan`,
    json: {
      product_id: input.productId,
      quantity: 1,
      proration_billing_mode: input.prorationBillingMode,
      on_payment_failure: "prevent_change",
    },
    idempotencyKey: input.idempotencyKey,
    schema: dodoChangePlanResponseSchema,
    signal,
  });
  if (result.isErr()) {
    const { error } = result;
    if (error.code === "UPSTREAM_ERROR" && (error.status === 402 || error.status === 422)) {
      return { kind: "payment_failed" };
    }
    throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  }
  return parseChangePlanOutcome(result.value, dodo.checkoutOrigin);
}

/**
 * Schedules a downgrade, shorter interval, or renewal price change at the next billing date.
 * Ticket 01 must confirm whether `effective_at` expects an ISO timestamp or `"next_billing_date"`.
 */
export async function scheduleDodoPlanChange(
  dodo: DodoSettings,
  input: { subscriptionId: string; productId: string; effectiveAt: Date; idempotencyKey: string },
  signal: AbortSignal,
): Promise<void> {
  assertSafeSubscriptionId(input.subscriptionId);
  const result = await requestDodo(dodo, {
    method: "POST",
    path: `/subscriptions/${input.subscriptionId}/change-plan`,
    json: {
      product_id: input.productId,
      quantity: 1,
      proration_billing_mode: "full_immediately",
      effective_at: input.effectiveAt.toISOString(),
    },
    idempotencyKey: input.idempotencyKey,
    schema: dodoScheduledChangeSchema,
    signal,
  });
  if (result.isErr()) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
}

/**
 * Removes a scheduled or pending plan change in Dodo. Treats 404 as already removed.
 * Exact method/path and status codes must be confirmed against Dodo test mode in Ticket 01.
 */
export async function deleteDodoScheduledChange(
  dodo: DodoSettings,
  subscriptionId: string,
  idempotencyKey: string,
  signal: AbortSignal,
): Promise<void> {
  assertSafeSubscriptionId(subscriptionId);
  const result = await safeFetch(`${dodo.apiBaseUrl}/subscriptions/${subscriptionId}/change-plan/scheduled`, {
    deadlineMs: dodo.deadlineMs,
    maxAttempts: dodo.maxAttempts,
    baseBackoffMs: dodo.baseBackoffMs,
    maxBackoffMs: dodo.maxBackoffMs,
    method: "DELETE",
    empty: true,
    headers: {
      authorization: `Bearer ${dodo.apiKey}`,
      "idempotency-key": idempotencyKey,
    },
    signal,
  });
  if (result.isOk()) return;
  const { error } = result;
  if (error.code === "UPSTREAM_ERROR" && error.status === 404) return;
  dodo.onFailure?.({ code: error.code, status: "status" in error ? error.status : undefined });
  throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
}

/** Resolves the succeeded payment for a completed upgrade, preferring the response payment ID. */
export async function resolveUpgradePayment(
  dodo: DodoSettings,
  target: {
    dodoSubscriptionId: string;
    paymentIdFromResponse: string | undefined;
    knownPaymentIds: ReadonlySet<string>;
  },
  signal: AbortSignal,
): Promise<DodoPayment> {
  if (target.paymentIdFromResponse !== undefined) {
    const payment = await readDodoPayment(dodo, target.paymentIdFromResponse, signal);
    if (payment !== undefined && payment.status === "succeeded") return payment;
    throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  }
  const payments = await readSubscriptionPayments(dodo, target.dodoSubscriptionId, signal);
  const newest = payments
    .filter((item) => item.status === "succeeded" && !target.knownPaymentIds.has(item.paymentId))
    .toSorted((a, b) => a.chargedAt.getTime() - b.chargedAt.getTime())
    .at(-1);
  if (newest === undefined) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  return newest;
}
