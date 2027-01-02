import type { TenantTransaction } from "@acme/db";
import { UpstreamFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import {
  currentCreditMonthBounds,
  defaultMinimumChargeCents,
  proratedCreditDelta,
  readGrantedUpgradeCredits,
  readTermWindows,
  resolveNextTermStart,
} from "./annual-upgrade-math.ts";
import { callDodoChangePlanPreview } from "./dodo-plan-changes.ts";
import type { DodoPayment } from "./dodo-records.ts";
import {
  grantUpgradeCreditsIfActive,
  insertUpgradeTerm,
  settleUpgradeOrderAndPayment,
} from "./plan-change-store.ts";
import {
  refusePlanChange,
  type PlanChangeOptions,
  type PlanChangeRefusal,
  type UpgradeOrderRow,
  type UpgradePreviewChoice,
} from "./plan-change-types.ts";
import { beginUpgradePreview, executeUpgradeStart, readAlreadyPaidUpgrade } from "./upgrade-shared.ts";
import { readWallet } from "./wallet.ts";

export {
  defaultMinimumChargeCents,
  proratedCreditDelta,
  type ProratedCreditDeltaInput,
} from "./annual-upgrade-math.ts";

export type AnnualUpgradeChoice = UpgradePreviewChoice & { requestKey: string };

export type AnnualUpgradeOptions = PlanChangeOptions & {
  /** Minimum prorated charge before tax accepted immediately by Dodo. Defaults to 50 cents USD. */
  minimumChargeCents?: number | undefined;
};

export type AnnualUpgradePreviewResult =
  | {
      status: "ok";
      chargeCents: number;
      taxCents: number;
      totalCents: number;
      currency: "USD";
      taxIncluded: boolean;
      keptCredits: number;
      addedCredits: number;
      totalCreditsAfter: number;
      nextMonthCredits: number;
      renewalDate: string;
    }
  | {
      status: "below_minimum";
      offerAtRenewal: true;
      renewalDate: string;
      keptCredits: number;
      nextMonthCredits: number;
    }
  | { status: "refused"; reason: PlanChangeRefusal };

export type AnnualUpgradeStartResult =
  | {
      status: "ok";
      renewalDate: string;
      addedCredits: number;
      totalCreditsAfter: number;
      nextMonthCredits: number;
    }
  | { status: "action_required"; url: string }
  | { status: "refused"; reason: PlanChangeRefusal };

function buildAnnualPreviewResult(
  ctx: {
    now: Date;
    keptCredits: number;
    sub: { monthlyCredits: number };
    offer: { monthlyCredits: number; taxIncluded: boolean };
    extra: { periodEnd: Date; monthStartsAt: Date; monthEndsAt: Date };
  },
  preview: { chargeCents: number; taxCents: number; totalCents: number },
  minimumChargeCents: number,
): AnnualUpgradePreviewResult {
  const renewalDate = ctx.extra.periodEnd.toISOString();
  const base = { renewalDate, keptCredits: ctx.keptCredits, nextMonthCredits: ctx.offer.monthlyCredits };
  if (preview.chargeCents < minimumChargeCents) {
    return { status: "below_minimum", offerAtRenewal: true, ...base };
  }
  const addedCredits = proratedCreditDelta({
    currentMonthlyCredits: ctx.sub.monthlyCredits,
    targetMonthlyCredits: ctx.offer.monthlyCredits,
    monthStartsAt: ctx.extra.monthStartsAt,
    monthEndsAt: ctx.extra.monthEndsAt,
    now: ctx.now,
  });
  const { chargeCents, taxCents, totalCents } = preview;
  return {
    status: "ok",
    chargeCents,
    taxCents,
    totalCents,
    currency: "USD",
    taxIncluded: ctx.offer.taxIncluded,
    addedCredits,
    totalCreditsAfter: ctx.keptCredits + addedCredits,
    ...base,
  };
}

/**
 * Previews a prorated annual upgrade without creating an order or modifying Dodo state.
 * Returns `below_minimum` when the pre-tax charge is below Dodo's minimum charge.
 */
export async function previewAnnualUpgrade(
  options: AnnualUpgradeOptions,
  tenantId: TenantId,
  choice: UpgradePreviewChoice,
): Promise<AnnualUpgradePreviewResult> {
  const minimumChargeCents = options.minimumChargeCents ?? defaultMinimumChargeCents;
  const ctx = await beginUpgradePreview(options, tenantId, {
    choice,
    expectedKind: "upgrade_annual",
    readExtra: async (tx, sub, now) => {
      const { activeTerm, latestTerm } = await readTermWindows(tx, sub.subscriptionId, now);
      if (activeTerm === undefined || latestTerm === undefined) return refusePlanChange("no_subscription");
      return { periodEnd: latestTerm.endsAt, ...currentCreditMonthBounds(activeTerm, latestTerm.endsAt, now) };
    },
  });
  if ("status" in ctx) return ctx;
  const preview = await callDodoChangePlanPreview(
    ctx.dodo,
    {
      subscriptionId: ctx.sub.dodoSubscriptionId,
      productId: ctx.offer.productId,
      prorationBillingMode: "prorated_immediately_keep_cycle",
    },
    AbortSignal.timeout(ctx.dodo.deadlineMs),
  );
  return buildAnnualPreviewResult(ctx, preview, minimumChargeCents);
}

async function computeAnnualUpgradeGrant(
  tx: TenantTransaction,
  input: { subscriptionId: string; order: UpgradeOrderRow },
) {
  const { activeTerm, latestTerm } = await readTermWindows(tx, input.subscriptionId, input.order.created_at);
  if (latestTerm === undefined) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: false });
  const originalPeriodEnd = latestTerm.endsAt;
  const currentTerm = activeTerm ?? latestTerm;
  const { monthStartsAt, monthEndsAt } = currentCreditMonthBounds(
    currentTerm,
    originalPeriodEnd,
    input.order.created_at,
  );
  const addedCredits = proratedCreditDelta({
    currentMonthlyCredits: currentTerm.monthlyCredits,
    targetMonthlyCredits: input.order.credits,
    monthStartsAt,
    monthEndsAt,
    now: input.order.created_at,
  });
  const startsAt = resolveNextTermStart({
    latestStartsAt: latestTerm.startsAt,
    orderCreatedAt: input.order.created_at,
    monthEndsAt,
    originalPeriodEnd,
  });
  return { originalPeriodEnd, monthEndsAt, addedCredits, startsAt };
}

async function settleAnnualUpgradeTerms(
  tx: TenantTransaction,
  input: { subscriptionId: string; order: UpgradeOrderRow; paymentId: string; now: Date },
): Promise<{ renewalDate: string; addedCredits: number }> {
  const { subscriptionId, order, paymentId, now } = input;
  const grant = await computeAnnualUpgradeGrant(tx, { subscriptionId, order });
  await insertUpgradeTerm(tx, {
    subscriptionId,
    paymentId,
    order,
    intervalMonths: order.interval_months ?? 12,
    startsAt: grant.startsAt,
    endsAt: grant.originalPeriodEnd,
    now,
  });
  await grantUpgradeCreditsIfActive(tx, {
    paymentId,
    credits: grant.addedCredits,
    startsAt: order.created_at,
    expiresAt: grant.monthEndsAt,
    now,
  });
  return { renewalDate: grant.originalPeriodEnd.toISOString(), addedCredits: grant.addedCredits };
}

/** Applies a confirmed prorated annual upgrade inside a tenant transaction. */
export async function applyAnnualUpgrade(
  tx: TenantTransaction,
  input: { subscriptionId: string; order: UpgradeOrderRow; payment: DodoPayment; now: Date },
): Promise<{ renewalDate: string; addedCredits: number; totalCreditsAfter: number }> {
  await settleUpgradeOrderAndPayment(tx, input.order.id, input.payment, input.now);
  const settled = await settleAnnualUpgradeTerms(tx, {
    subscriptionId: input.subscriptionId,
    order: input.order,
    paymentId: input.payment.paymentId,
    now: input.now,
  });
  const wallet = await readWallet(tx, input.now);
  return { ...settled, totalCreditsAfter: wallet.available };
}

/**
 * Starts a prorated annual upgrade with `proration_billing_mode: "prorated_immediately_keep_cycle"`
 * and `on_payment_failure: "prevent_change"`.
 */
export function startAnnualUpgrade(
  options: AnnualUpgradeOptions,
  tenantId: TenantId,
  choice: AnnualUpgradeChoice,
): Promise<AnnualUpgradeStartResult> {
  return executeUpgradeStart(options, tenantId, choice, {
    expectedKind: "upgrade_annual",
    prorationBillingMode: "prorated_immediately_keep_cycle",
    onAlreadyPaid: async ({ order, graceDays }) => {
      const settled = await readAlreadyPaidUpgrade(options, tenantId, {
        order,
        graceDays,
        defaultIntervalMonths: 12,
        readAddedCredits: (tx) => readGrantedUpgradeCredits(tx, order.id),
      });
      return { status: "ok", ...settled, nextMonthCredits: order.credits };
    },
    onSucceeded: async ({ sub, order, payment }) => {
      const applied = await options.database.withTenant(tenantId, (tx) =>
        applyAnnualUpgrade(tx, { subscriptionId: sub.subscriptionId, order, payment, now: options.now() }),
      );
      return { status: "ok", ...applied, nextMonthCredits: order.credits };
    },
  });
}
