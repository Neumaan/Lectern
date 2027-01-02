import { recordWebhookEventOnce, type Database, type TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import type { DodoPayment, DodoSubscription } from "./dodo-records.ts";
import { classifyRefundState } from "./reversals.ts";

export type SyncTarget = { kind: "payment" | "subscription"; id: string };

export type WebhookRecord = {
  eventId: string;
  eventType: string;
  payloadHash: string;
};

const idSchema = z.object({ id: z.string() });
export const liveSubSchema = z.object({
  id: z.string(),
  dodo_subscription_id: z.string(),
  has_paid_payment: z.boolean(),
});
export const lastReadSchema = z.object({ last_read_started_at: z.date().nullable() });

function refundStatusOf(payment: DodoPayment): "partial" | "full" | null {
  const state = classifyRefundState(payment.refunds);
  return state === "none" ? null : state;
}

function disputeStatusOf(payment: DodoPayment): string | null {
  return payment.disputes.at(-1)?.dispute_status ?? null;
}

export type TermRowInput = {
  subscriptionId: string;
  paymentId: string;
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
  productId: string;
  settingsVersion: number;
  startsAt: Date;
  endsAt: Date;
  now: Date;
};

/** Inserts one subscription term row once per Dodo payment ID. */
export async function insertSubscriptionTermRow(tx: TenantTransaction, input: TermRowInput): Promise<void> {
  await tx.execute(
    `INSERT INTO app.subscription_terms
        (tenant_id, subscription_id, dodo_payment_id, plan_key, interval_months, usd_cents, tax_included,
          monthly_credits, dodo_product_id, settings_version, starts_at, ends_at, created_at)
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      ON CONFLICT (tenant_id, dodo_payment_id) DO NOTHING`,
    [
      input.subscriptionId,
      input.paymentId,
      input.planKey,
      input.intervalMonths,
      input.usdCents,
      input.taxIncluded,
      input.monthlyCredits,
      input.productId,
      input.settingsVersion,
      input.startsAt,
      input.endsAt,
      input.now,
    ],
  );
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
