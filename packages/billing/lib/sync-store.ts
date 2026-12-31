import { recordWebhookEventOnce, type Database, type TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { creditMonthEnd, creditMonthKey } from "./access.ts";
import type { DodoPayment, DodoSubscription } from "./dodo-records.ts";
import { grantCredits } from "./ledger.ts";
import { bigintSchema } from "./pricing.ts";

export type SyncTarget = { kind: "payment" | "subscription"; id: string };

export type WebhookRecord = {
  eventId: string;
  eventType: string;
  payloadHash: string;
};

export const orderTermsSchema = z.object({
  id: z.string(),
  kind: z.enum(["plan", "pack", "upgrade"]),
  offer_key: z.string(),
  interval_months: bigintSchema.nullable(),
  valid_days: bigintSchema.nullable(),
  usd_cents: bigintSchema,
  tax_included: z.boolean(),
  credits: bigintSchema,
  dodo_product_id: z.string(),
  settings_version: bigintSchema,
});
export type OrderTerms = z.infer<typeof orderTermsSchema>;

export const idSchema = z.object({ id: z.string() });
export const liveSubSchema = z.object({ id: z.string(), dodo_subscription_id: z.string() });
export const lastReadSchema = z.object({ last_read_started_at: z.date().nullable() });

function refundStatusOf(payment: DodoPayment): "partial" | "full" | null {
  const succeeded = payment.refunds.filter((r) => r.status === "succeeded");
  if (succeeded.length === 0) return null;
  return succeeded.some((r) => r.is_partial !== true) ? "full" : "partial";
}

function disputeStatusOf(payment: DodoPayment): string | null {
  return payment.disputes.at(-1)?.dispute_status ?? null;
}

export async function recordMismatch(
  database: Pick<Database, "withTenant">,
  operationsTenantId: TenantId,
  mismatch: { kind: string; reference: string; accountTenantId?: TenantId },
  context: { webhook?: WebhookRecord | undefined; now: Date },
): Promise<void> {
  await database.withTenant(operationsTenantId, async (tx) => {
    await tx.execute(
      `INSERT INTO app.billing_mismatches (tenant_id, kind, dodo_reference, account_tenant_id, found_at)
        VALUES (app.current_tenant_id(), $1, $2, $3, $4)
        ON CONFLICT (tenant_id, kind, dodo_reference) DO NOTHING`,
      [mismatch.kind, mismatch.reference, mismatch.accountTenantId ?? null, context.now],
    );
    if (context.webhook !== undefined) {
      await recordWebhookEventOnce(tx, {
        tenantId: operationsTenantId,
        provider: "dodo",
        eventId: context.webhook.eventId,
        eventType: context.webhook.eventType,
        payloadHash: context.webhook.payloadHash,
        payload: { kind: mismatch.kind },
      });
    }
  });
}

export async function upsertPayment(tx: TenantTransaction, orderId: string, payment: DodoPayment): Promise<void> {
  await tx.execute(
    `INSERT INTO app.payments (tenant_id, dodo_payment_id, order_id, dodo_subscription_id, total_cents, tax_cents,
        currency, status, refund_status, dispute_status, charged_at)
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (dodo_payment_id) DO UPDATE SET
        total_cents = EXCLUDED.total_cents,
        tax_cents = EXCLUDED.tax_cents,
        status = EXCLUDED.status,
        refund_status = EXCLUDED.refund_status,
        dispute_status = EXCLUDED.dispute_status`,
    [
      payment.paymentId,
      orderId,
      payment.subscriptionId ?? null,
      payment.totalCents,
      payment.taxCents,
      payment.currency,
      payment.status,
      refundStatusOf(payment),
      disputeStatusOf(payment),
      payment.chargedAt,
    ],
  );
}

export async function markOrderPaid(tx: TenantTransaction, orderId: string, now: Date): Promise<void> {
  await tx.execute(
    `UPDATE app.billing_orders SET status = 'paid', settled_at = COALESCE(settled_at, $2)
      WHERE tenant_id = app.current_tenant_id() AND id = $1`,
    [orderId, now],
  );
}

export async function upsertSubscription(
  tx: TenantTransaction,
  orderId: string,
  sub: DodoSubscription,
): Promise<string> {
  const [row] = await tx.execute(
    `INSERT INTO app.subscriptions (tenant_id, order_id, dodo_subscription_id, dodo_status,
        cancel_at_period_end, created_at)
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5)
      ON CONFLICT (dodo_subscription_id) DO UPDATE SET
        dodo_status = EXCLUDED.dodo_status,
        cancel_at_period_end = EXCLUDED.cancel_at_period_end
      RETURNING id`,
    [orderId, sub.subscriptionId, sub.status, sub.cancelAtPeriodEnd, sub.createdAt],
  );
  return idSchema.parse(row).id;
}

const agreedTermsSchema = z.object({
  plan_key: z.string(),
  interval_months: bigintSchema,
  usd_cents: bigintSchema,
  tax_included: z.boolean(),
  monthly_credits: bigintSchema,
  dodo_product_id: z.string(),
  settings_version: bigintSchema,
});
type AgreedTerms = z.infer<typeof agreedTermsSchema>;

async function resolveTermTerms(
  tx: TenantTransaction,
  input: { order: OrderTerms; subId: string; chargedProductId: string },
): Promise<{ terms: AgreedTerms; unknownProduct: boolean }> {
  const existing = await tx.execute(
    `SELECT plan_key, interval_months, usd_cents, tax_included, monthly_credits, dodo_product_id, settings_version
      FROM app.subscription_terms
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1
      ORDER BY ends_at DESC`,
    [input.subId],
  );
  if (existing.length === 0) {
    const { order } = input;
    return {
      terms: {
        plan_key: order.offer_key,
        interval_months: order.interval_months ?? 1,
        usd_cents: order.usd_cents,
        tax_included: order.tax_included,
        monthly_credits: order.credits,
        dodo_product_id: order.dodo_product_id,
        settings_version: order.settings_version,
      },
      unknownProduct: input.chargedProductId !== order.dodo_product_id,
    };
  }
  const parsed = existing.map((row) => agreedTermsSchema.parse(row));
  const matched = parsed.find((row) => row.dodo_product_id === input.chargedProductId);
  if (matched !== undefined) return { terms: matched, unknownProduct: false };
  const latest = parsed[0];
  if (latest === undefined) throw new Error("Expected at least one prior subscription term");
  return { terms: latest, unknownProduct: true };
}

async function insertSubscriptionTerm(
  tx: TenantTransaction,
  input: { subId: string; paymentId: string; terms: AgreedTerms; start: Date; end: Date; now: Date },
): Promise<void> {
  const { subId, paymentId, terms, start, end, now } = input;
  await tx.execute(
    `INSERT INTO app.subscription_terms (tenant_id, subscription_id, dodo_payment_id, plan_key, interval_months,
        usd_cents, tax_included, monthly_credits, dodo_product_id, settings_version, starts_at, ends_at, created_at)
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (tenant_id, dodo_payment_id) DO NOTHING`,
    [
      subId,
      paymentId,
      terms.plan_key,
      terms.interval_months,
      terms.usd_cents,
      terms.tax_included,
      terms.monthly_credits,
      terms.dodo_product_id,
      terms.settings_version,
      start,
      end,
      now,
    ],
  );
}

export async function applyPlanGrant(
  tx: TenantTransaction,
  input: { order: OrderTerms; subId: string; sub: DodoSubscription; payment: DodoPayment },
  now: Date,
): Promise<{ mismatch?: { kind: "unknown_renewal_product"; reference: string } }> {
  const { order, subId, sub, payment } = input;
  const { periodStart, periodEnd } = sub;
  if (periodStart === undefined || periodEnd === undefined || periodEnd <= periodStart) return {};
  if (order.interval_months === null) return {};
  const [alreadyRecorded] = await tx.execute(
    "SELECT 1 FROM app.subscription_terms WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1",
    [payment.paymentId],
  );
  if (alreadyRecorded !== undefined) return {};
  const chargedProductId = payment.productId ?? sub.productId;
  const { terms, unknownProduct } = await resolveTermTerms(tx, { order, subId, chargedProductId });
  await insertSubscriptionTerm(tx, {
    subId,
    paymentId: payment.paymentId,
    terms,
    start: periodStart,
    end: periodEnd,
    now,
  });
  const grant = {
    source: "plan" as const,
    key: `${subId}:${creditMonthKey(periodStart)}`,
    credits: terms.monthly_credits,
    startsAt: periodStart,
    expiresAt: creditMonthEnd(periodStart, 0, periodEnd),
    paymentId: payment.paymentId,
  };
  if (grant.expiresAt > now) await grantCredits(tx, grant, now);
  return unknownProduct ? { mismatch: { kind: "unknown_renewal_product", reference: payment.paymentId } } : {};
}

const dayMs = 86_400_000;

/** Grants a credit pack once per payment, with expiry counted from the purchase date. */
export async function applyPackGrant(
  tx: TenantTransaction,
  input: { order: OrderTerms; payment: DodoPayment },
  now: Date,
): Promise<void> {
  const { order, payment } = input;
  if (order.valid_days === null) return;
  const expiresAt = new Date(payment.chargedAt.getTime() + order.valid_days * dayMs);
  if (expiresAt <= now) return;
  await grantCredits(
    tx,
    {
      source: "pack",
      key: payment.paymentId,
      credits: order.credits,
      startsAt: payment.chargedAt,
      expiresAt,
      paymentId: payment.paymentId,
    },
    now,
  );
}
