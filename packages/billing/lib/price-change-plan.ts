import type { TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import {
  deletePendingChangeById,
  updatePendingCreditsOnly,
  type PendingPlanChangeRow,
} from "./pending-change-store.ts";
import type { CatalogOffer, ScheduledChangeBaseOptions } from "./plan-change-types.ts";
import { bigintSchema } from "./pricing.ts";
import { readSubscriptionState } from "./subscription-state.ts";

import type { PriceChangeEmailKeyInput, PriceChangingEmailPayload } from "./plan-change-types.ts";
export type { PriceChangeEmailKeyInput, PriceChangingEmailPayload };

export type PriceChangeOptions = ScheduledChangeBaseOptions & {
  /** Queues one notice inside the tenant transaction. Returns true when a new message was stored. */
  queuePriceChangingEmail?:
    | ((tx: TenantTransaction, payload: PriceChangingEmailPayload) => Promise<boolean>)
    | undefined;
  /** Runs after commit when `queuePriceChangingEmail` returned true. */
  deliverNotices?: ((tenantId: TenantId) => Promise<void>) | undefined;
};

export type PriceChangeSkipReason =
  | "unavailable"
  | "no_subscription"
  | "ended"
  | "ending"
  | "in_grace"
  | "upgrade_pending"
  | "no_published_price"
  | "no_product_id";

export type PriceChangeResult =
  | { status: "unchanged" }
  | { status: "removed_rollback" }
  | { status: "credits_notice_only"; emailQueued: boolean }
  | { status: "scheduled" | "rescheduled"; kind: "price_change" | "renewal"; emailQueued: boolean }
  | { status: "skipped"; reason: PriceChangeSkipReason };

export type TermSnapshot = { usdCents: number; taxIncluded: boolean; monthlyCredits: number };
type ResolvedTarget = CatalogOffer;

export type PlanCommon = {
  subscriptionId: string;
  dodoSubscriptionId: string;
  periodEnd: Date;
  baseline: TermSnapshot;
  target: ResolvedTarget;
  requestKey: string;
  snapshotId: string | undefined;
  snapshotRequestKey: string | null | undefined;
};

export type ReconcilePlan =
  | { kind: "done"; result: PriceChangeResult }
  | (PlanCommon & { kind: "delete_in_dodo"; existingId: string; shouldQueueNotice: boolean })
  | (PlanCommon & {
      kind: "schedule_in_dodo";
      mode: "renewal" | "price_change";
      existingId?: string;
      wasDropped: boolean;
      productId: string;
      idempotencyKey: string;
      shouldQueueNotice: boolean;
    });

const currentTermSchema = z.object({
  plan_key: z.string(),
  interval_months: bigintSchema,
  usd_cents: bigintSchema,
  tax_included: z.boolean(),
  monthly_credits: bigintSchema,
  dodo_product_id: z.string(),
  ends_at: z.date(),
});

const currentTermSql = `
  SELECT term.plan_key, term.interval_months, term.usd_cents, term.tax_included,
      term.monthly_credits, term.dodo_product_id, term.ends_at
    FROM app.subscription_terms AS term
    WHERE term.tenant_id = app.current_tenant_id() AND term.subscription_id = $1
    ORDER BY EXISTS (
      SELECT 1 FROM app.payments AS tp
      WHERE tp.tenant_id = term.tenant_id AND tp.dodo_payment_id = term.dodo_payment_id
        AND (COALESCE(tp.refund_status, '') = 'full'
          OR COALESCE(tp.dispute_status, '') IN ('dispute_lost', 'dispute_accepted', 'dispute_expired', 'dispute_cancelled'))
    ) ASC, term.ends_at DESC
    LIMIT 1`;

/** Builds the unique email idempotency key for a renewal price or credit change notice. */
export function priceChangeEmailKey(input: PriceChangeEmailKeyInput): string {
  const taxFlag = input.taxIncluded ? "inc" : "exc";
  return `price-change:${input.subscriptionId}:${input.renewalDate}:${input.usdCents}:${taxFlag}:${input.monthlyCredits}`;
}

export async function queuePriceNotice(
  options: Pick<PriceChangeOptions, "queuePriceChangingEmail">,
  tx: TenantTransaction,
  common: Pick<PlanCommon, "subscriptionId" | "periodEnd" | "baseline" | "target">,
): Promise<boolean> {
  if (options.queuePriceChangingEmail === undefined) return false;
  const renewalDate = common.periodEnd.toISOString();
  return options.queuePriceChangingEmail(tx, {
    key: priceChangeEmailKey({
      subscriptionId: common.subscriptionId,
      renewalDate,
      usdCents: common.target.usdCents,
      taxIncluded: common.target.taxIncluded,
      monthlyCredits: common.target.monthlyCredits,
    }),
    values: {
      subscriptionId: common.subscriptionId,
      planKey: common.target.planKey,
      intervalMonths: common.target.intervalMonths,
      renewalDate,
      oldUsdCents: common.baseline.usdCents,
      oldTaxIncluded: common.baseline.taxIncluded,
      oldMonthlyCredits: common.baseline.monthlyCredits,
      newUsdCents: common.target.usdCents,
      newTaxIncluded: common.target.taxIncluded,
      newMonthlyCredits: common.target.monthlyCredits,
    },
  });
}

export async function readCurrentTerm(tx: TenantTransaction, subscriptionId: string) {
  const [row] = await tx.execute(currentTermSql, [subscriptionId]);
  return row === undefined ? undefined : currentTermSchema.parse(row);
}

export async function checkEligibleSubscription(
  tx: TenantTransaction,
  graceDays: number,
  now: Date,
): Promise<
  { ok: false; reason: PriceChangeSkipReason } | { ok: true; subscriptionId: string; dodoSubscriptionId: string }
> {
  const subState = await readSubscriptionState(tx, { graceDays, now });
  if (
    subState.state === "none" ||
    subState.subscriptionId === undefined ||
    subState.dodoSubscriptionId === undefined
  ) {
    return { ok: false, reason: "no_subscription" };
  }
  if (subState.state === "ended" || subState.endedAt !== null) return { ok: false, reason: "ended" };
  if (subState.state === "ending") return { ok: false, reason: "ending" };
  if (subState.state === "grace") return { ok: false, reason: "in_grace" };
  return { ok: true, subscriptionId: subState.subscriptionId, dodoSubscriptionId: subState.dodoSubscriptionId };
}

function diffBaselineTarget(common: PlanCommon) {
  return {
    priceChanged:
      common.target.usdCents !== common.baseline.usdCents ||
      common.target.taxIncluded !== common.baseline.taxIncluded,
    creditsChanged: common.target.monthlyCredits !== common.baseline.monthlyCredits,
  };
}

async function updateCreditsAndNotify(
  tx: TenantTransaction,
  options: PriceChangeOptions,
  input: { common: PlanCommon; existingId: string; now: Date },
): Promise<ReconcilePlan> {
  const { common, existingId, now } = input;
  await updatePendingCreditsOnly(tx, {
    id: existingId,
    monthlyCredits: common.target.monthlyCredits,
    settingsVersion: common.target.settingsVersion,
    now,
  });
  const emailQueued = await queuePriceNotice(options, tx, common);
  return { kind: "done", result: { status: "credits_notice_only", emailQueued } };
}

export async function planCustomerRenewal(
  tx: TenantTransaction,
  options: PriceChangeOptions,
  input: { common: PlanCommon; existing: PendingPlanChangeRow; now: Date },
): Promise<ReconcilePlan> {
  const { common, existing, now } = input;
  const { priceChanged, creditsChanged } = diffBaselineTarget(common);
  const wasDropped = existing.status === "failed";
  if (!priceChanged && !creditsChanged && !wasDropped) return { kind: "done", result: { status: "unchanged" } };
  if (priceChanged || wasDropped) {
    if (common.target.productId === undefined) {
      return { kind: "done", result: { status: "skipped", reason: "no_product_id" } };
    }
    return {
      ...common,
      kind: "schedule_in_dodo",
      mode: "renewal",
      existingId: existing.id,
      wasDropped,
      productId: common.target.productId,
      idempotencyKey: `price-renewal-${common.subscriptionId}-${common.requestKey}`,
      shouldQueueNotice: priceChanged || creditsChanged,
    };
  }
  return updateCreditsAndNotify(tx, options, { common, existingId: existing.id, now });
}

async function handleCreditsOrRollback(
  tx: TenantTransaction,
  options: PriceChangeOptions,
  input: { common: PlanCommon; existingPriceChange: PendingPlanChangeRow | undefined; priceChanged: boolean },
): Promise<ReconcilePlan> {
  const { common, existingPriceChange, priceChanged } = input;
  if (existingPriceChange?.status === "pending") {
    return {
      ...common,
      kind: "delete_in_dodo",
      existingId: existingPriceChange.id,
      shouldQueueNotice: priceChanged,
    };
  }
  if (existingPriceChange !== undefined) await deletePendingChangeById(tx, existingPriceChange.id);
  if (!priceChanged) return { kind: "done", result: { status: "removed_rollback" } };
  const emailQueued = await queuePriceNotice(options, tx, common);
  return { kind: "done", result: { status: "credits_notice_only", emailQueued } };
}

async function checkSameScheduledPrice(
  tx: TenantTransaction,
  options: PriceChangeOptions,
  input: { common: PlanCommon; existing: PendingPlanChangeRow; now: Date },
): Promise<ReconcilePlan | undefined> {
  const { common, existing, now } = input;
  if (existing.status !== "pending" || existing.effective_at.getTime() !== common.periodEnd.getTime())
    return undefined;
  const samePrice =
    existing.target_usd_cents === common.target.usdCents &&
    existing.target_tax_included === common.target.taxIncluded;
  if (!samePrice) return undefined;
  if (existing.target_monthly_credits === common.target.monthlyCredits) {
    return { kind: "done", result: { status: "unchanged" } };
  }
  return updateCreditsAndNotify(tx, options, { common, existingId: existing.id, now });
}

function buildPriceChangeSchedulePlan(
  common: PlanCommon,
  existingPriceChange: PendingPlanChangeRow | undefined,
): ReconcilePlan {
  if (common.target.productId === undefined)
    return { kind: "done", result: { status: "skipped", reason: "no_product_id" } };
  return {
    ...common,
    kind: "schedule_in_dodo",
    mode: "price_change",
    wasDropped: existingPriceChange?.status === "failed",
    productId: common.target.productId,
    idempotencyKey: `price-change-${common.subscriptionId}-${common.requestKey}`,
    shouldQueueNotice: true,
  };
}

export async function planCurrentPlan(
  tx: TenantTransaction,
  options: PriceChangeOptions,
  input: { common: PlanCommon; existing: PendingPlanChangeRow | undefined; now: Date },
): Promise<ReconcilePlan> {
  const { common, existing, now } = input;
  const existingPriceChange = existing?.kind === "price_change" ? existing : undefined;
  const { priceChanged, creditsChanged } = diffBaselineTarget(common);
  if (!priceChanged) {
    if (!creditsChanged && existingPriceChange === undefined)
      return { kind: "done", result: { status: "unchanged" } };
    return handleCreditsOrRollback(tx, options, { common, existingPriceChange, priceChanged: creditsChanged });
  }
  if (existingPriceChange !== undefined) {
    const matched = await checkSameScheduledPrice(tx, options, { common, existing: existingPriceChange, now });
    if (matched !== undefined) return matched;
  }
  return buildPriceChangeSchedulePlan(common, existingPriceChange);
}
