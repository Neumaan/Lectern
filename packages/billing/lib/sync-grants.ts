import type { TenantTransaction } from "@acme/db";
import { z } from "zod";
import { creditMonthEnd, creditMonthKey, dayMs } from "./access.ts";
import type { DodoPayment, DodoSubscription } from "./dodo-records.ts";
import { grantCredits } from "./ledger.ts";
import type { OrderTerms } from "./orders.ts";
import { bigintSchema } from "./pricing.ts";
import { insertSubscriptionTermRow } from "./sync-store.ts";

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

const pendingTermsSchema = z.object({
  id: z.string(),
  target_plan_key: z.string(),
  target_interval_months: bigintSchema,
  target_usd_cents: bigintSchema,
  target_tax_included: z.boolean(),
  target_monthly_credits: bigintSchema,
  target_dodo_product_id: z.string(),
  target_settings_version: bigintSchema,
});

type ResolvedTermTerms = {
  terms: AgreedTerms;
  unknownProduct: boolean;
  consumedPendingId?: string;
};

function termsFromOrder(order: OrderTerms): AgreedTerms {
  return {
    plan_key: order.offer_key,
    interval_months: order.interval_months ?? 1,
    usd_cents: order.usd_cents,
    tax_included: order.tax_included,
    monthly_credits: order.credits,
    dodo_product_id: order.dodo_product_id,
    settings_version: order.settings_version,
  };
}

async function matchPendingTerms(
  tx: TenantTransaction,
  subId: string,
  chargedProductId: string,
): Promise<ResolvedTermTerms | undefined> {
  const [pendingRow] = await tx.execute(
    `SELECT id, target_plan_key, target_interval_months, target_usd_cents, target_tax_included,
        target_monthly_credits, target_dodo_product_id, target_settings_version
      FROM app.pending_plan_changes
      WHERE tenant_id = app.current_tenant_id()
        AND subscription_id = $1
        AND kind IN ('renewal', 'price_change')
        AND status IN ('pending', 'failed')
      ORDER BY updated_at DESC
      LIMIT 1`,
    [subId],
  );
  if (pendingRow === undefined) return undefined;
  const pending = pendingTermsSchema.parse(pendingRow);
  if (pending.target_dodo_product_id !== chargedProductId) return undefined;
  return {
    terms: {
      plan_key: pending.target_plan_key,
      interval_months: pending.target_interval_months,
      usd_cents: pending.target_usd_cents,
      tax_included: pending.target_tax_included,
      monthly_credits: pending.target_monthly_credits,
      dodo_product_id: pending.target_dodo_product_id,
      settings_version: pending.target_settings_version,
    },
    unknownProduct: false,
    consumedPendingId: pending.id,
  };
}

async function resolveTermTerms(
  tx: TenantTransaction,
  input: { order: OrderTerms; subId: string; chargedProductId: string },
): Promise<ResolvedTermTerms> {
  const pendingMatch = await matchPendingTerms(tx, input.subId, input.chargedProductId);
  if (pendingMatch !== undefined) return pendingMatch;
  const existing = await tx.execute(
    `SELECT plan_key, interval_months, usd_cents, tax_included, monthly_credits, dodo_product_id, settings_version
      FROM app.subscription_terms
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1
      ORDER BY ends_at DESC`,
    [input.subId],
  );
  if (existing.length === 0) {
    return {
      terms: termsFromOrder(input.order),
      unknownProduct: input.chargedProductId !== input.order.dodo_product_id,
    };
  }
  const parsed = existing.map((row) => agreedTermsSchema.parse(row));
  const matched = parsed.find((row) => row.dodo_product_id === input.chargedProductId);
  if (matched !== undefined) return { terms: matched, unknownProduct: false };
  const latest = parsed[0];
  if (latest === undefined) throw new Error("Expected at least one prior subscription term");
  return { terms: latest, unknownProduct: true };
}

type TermGrantInput = {
  subId: string;
  paymentId: string;
  terms: AgreedTerms;
  periodStart: Date;
  periodEnd: Date;
  consumedPendingId?: string | undefined;
  now: Date;
};

async function grantFirstTermMonth(tx: TenantTransaction, input: TermGrantInput): Promise<void> {
  const expiresAt = creditMonthEnd(input.periodStart, 0, input.periodEnd);
  if (expiresAt <= input.now) return;
  await grantCredits(
    tx,
    {
      source: "plan",
      key: `${input.subId}:${creditMonthKey(input.periodStart)}`,
      credits: input.terms.monthly_credits,
      startsAt: input.periodStart,
      expiresAt,
      paymentId: input.paymentId,
    },
    input.now,
  );
}

async function insertTermAndGrantMonth(tx: TenantTransaction, input: TermGrantInput): Promise<void> {
  const { subId, paymentId, terms, periodStart, periodEnd, consumedPendingId, now } = input;
  await insertSubscriptionTermRow(tx, {
    subscriptionId: subId,
    paymentId,
    planKey: terms.plan_key,
    intervalMonths: terms.interval_months,
    usdCents: terms.usd_cents,
    taxIncluded: terms.tax_included,
    monthlyCredits: terms.monthly_credits,
    productId: terms.dodo_product_id,
    settingsVersion: terms.settings_version,
    startsAt: periodStart,
    endsAt: periodEnd,
    now,
  });
  if (consumedPendingId !== undefined) {
    await tx.execute(
      "DELETE FROM app.pending_plan_changes WHERE tenant_id = app.current_tenant_id() AND id = $1",
      [consumedPendingId],
    );
  }
  await grantFirstTermMonth(tx, input);
}

/** Records a plan subscription term and grants its first credit month once per payment. */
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
  const resolved = await resolveTermTerms(tx, {
    order,
    subId,
    chargedProductId: payment.productId ?? sub.productId,
  });
  await insertTermAndGrantMonth(tx, {
    subId,
    paymentId: payment.paymentId,
    terms: resolved.terms,
    periodStart,
    periodEnd,
    consumedPendingId: resolved.consumedPendingId,
    now,
  });
  return resolved.unknownProduct
    ? { mismatch: { kind: "unknown_renewal_product", reference: payment.paymentId } }
    : {};
}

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
