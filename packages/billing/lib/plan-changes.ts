import type { TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { addUtcMonths, creditMonthEnd } from "./access.ts";
import type { DodoSettings } from "./dodo-client.ts";
import { callDodoChangePlanPreview } from "./dodo-plan-changes.ts";
import { readDodoSubscription, type DodoPayment } from "./dodo-records.ts";
import {
  grantUpgradeCreditsIfActive,
  insertUpgradeTerm,
  settleUpgradeOrderAndPayment,
} from "./plan-change-store.ts";
import type {
  ActiveUpgradeSubscription,
  MonthlyUpgradeChoice,
  MonthlyUpgradePreviewResult,
  MonthlyUpgradeStartResult,
  PlanChangeOptions,
  UpgradeOrderRow,
  UpgradePreviewChoice,
} from "./plan-change-types.ts";
import { beginUpgradePreview, executeUpgradeStart, readAlreadyPaidUpgrade } from "./upgrade-shared.ts";
import { readWallet } from "./wallet.ts";

export {
  classifyPlanChange,
  type MonthlyUpgradeChoice,
  type MonthlyUpgradePreviewResult,
  type MonthlyUpgradeStartResult,
  type PlanChangeKind,
  type PlanChangeOptions,
  type PlanChangeRefusal,
  type PlanTerm,
  type UpgradePreviewChoice,
} from "./plan-change-types.ts";

const latestTermSchema = z.object({ starts_at: z.date(), ends_at: z.date() });

/** Previews an immediate upgrade for a monthly subscriber without writing any order or changing Dodo state. */
export async function previewMonthlyUpgrade(
  options: PlanChangeOptions,
  tenantId: TenantId,
  choice: UpgradePreviewChoice,
): Promise<MonthlyUpgradePreviewResult> {
  const ctx = await beginUpgradePreview(options, tenantId, {
    choice,
    expectedKind: "upgrade_monthly",
    readExtra: () => Promise.resolve(undefined),
  });
  if ("status" in ctx) return ctx;
  const fallbackRenewalDate = addUtcMonths(ctx.now, ctx.offer.intervalMonths);
  const preview = await callDodoChangePlanPreview(
    ctx.dodo,
    {
      subscriptionId: ctx.sub.dodoSubscriptionId,
      productId: ctx.offer.productId,
      prorationBillingMode: "full_immediately",
      fallbackRenewalDate,
    },
    AbortSignal.timeout(ctx.dodo.deadlineMs),
  );
  return {
    status: "ok",
    chargeCents: preview.chargeCents,
    taxCents: preview.taxCents,
    totalCents: preview.totalCents,
    currency: "USD",
    taxIncluded: ctx.offer.taxIncluded,
    keptCredits: ctx.keptCredits,
    addedCredits: ctx.offer.monthlyCredits,
    totalCreditsAfter: ctx.keptCredits + ctx.offer.monthlyCredits,
    newRenewalDate: preview.newRenewalDate ?? fallbackRenewalDate.toISOString(),
  };
}

async function resolveMonthlyTermStart(
  tx: TenantTransaction,
  subscriptionId: string,
  orderCreatedAt: Date,
): Promise<Date> {
  const [latestRow] = await tx.execute(
    `SELECT starts_at, ends_at FROM app.subscription_terms
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1
      ORDER BY ends_at DESC LIMIT 1`,
    [subscriptionId],
  );
  const latest = latestRow === undefined ? undefined : latestTermSchema.parse(latestRow);
  return latest !== undefined && orderCreatedAt.getTime() <= latest.starts_at.getTime()
    ? new Date(latest.starts_at.getTime() + 1)
    : orderCreatedAt;
}

/** Applies a confirmed immediate monthly upgrade inside a tenant transaction. */
export async function applyImmediateUpgrade(
  tx: TenantTransaction,
  input: {
    subscriptionId: string;
    order: UpgradeOrderRow;
    payment: DodoPayment;
    newPeriodEnd: Date;
    now: Date;
  },
): Promise<{ totalCreditsAfter: number }> {
  const { subscriptionId, order, payment, newPeriodEnd, now } = input;
  await settleUpgradeOrderAndPayment(tx, order.id, payment, now);
  const startsAt = await resolveMonthlyTermStart(tx, subscriptionId, order.created_at);
  await insertUpgradeTerm(tx, {
    subscriptionId,
    paymentId: payment.paymentId,
    order,
    intervalMonths: order.interval_months ?? 1,
    startsAt,
    endsAt: newPeriodEnd,
    now,
  });
  await grantUpgradeCreditsIfActive(tx, {
    paymentId: payment.paymentId,
    credits: order.credits,
    startsAt: order.created_at,
    expiresAt: creditMonthEnd(order.created_at, 0, newPeriodEnd),
    now,
  });
  return { totalCreditsAfter: (await readWallet(tx, now)).available };
}

async function settleSucceededMonthlyUpgrade(
  options: PlanChangeOptions,
  tenantId: TenantId,
  input: { dodo: DodoSettings; sub: ActiveUpgradeSubscription; order: UpgradeOrderRow; payment: DodoPayment },
): Promise<MonthlyUpgradeStartResult> {
  const { dodo, sub, order, payment } = input;
  const latestSub = await readDodoSubscription(dodo, sub.dodoSubscriptionId, AbortSignal.timeout(dodo.deadlineMs));
  const fallbackEnd = addUtcMonths(order.created_at, order.interval_months ?? 1);
  const newPeriodEnd =
    latestSub?.periodEnd !== undefined && latestSub.periodEnd.getTime() > order.created_at.getTime()
      ? latestSub.periodEnd
      : fallbackEnd;
  const applied = await options.database.withTenant(tenantId, (tx) =>
    applyImmediateUpgrade(tx, {
      subscriptionId: sub.subscriptionId,
      order,
      payment,
      newPeriodEnd,
      now: options.now(),
    }),
  );
  return {
    status: "ok",
    newRenewalDate: newPeriodEnd.toISOString(),
    addedCredits: order.credits,
    totalCreditsAfter: applied.totalCreditsAfter,
  };
}

/**
 * Starts an immediate upgrade for a monthly subscriber.
 * Sends `proration_billing_mode: "full_immediately"` and `on_payment_failure: "prevent_change"` to Dodo.
 * On payment failure, cancels the pending change Dodo leaves behind and keeps the old plan, terms and credits.
 */
export function startMonthlyUpgrade(
  options: PlanChangeOptions,
  tenantId: TenantId,
  choice: MonthlyUpgradeChoice,
): Promise<MonthlyUpgradeStartResult> {
  return executeUpgradeStart(options, tenantId, choice, {
    expectedKind: "upgrade_monthly",
    prorationBillingMode: "full_immediately",
    onAlreadyPaid: async ({ order, graceDays }) => {
      const settled = await readAlreadyPaidUpgrade(options, tenantId, {
        order,
        graceDays,
        defaultIntervalMonths: 1,
        readAddedCredits: () => Promise.resolve(order.credits),
      });
      return {
        status: "ok",
        newRenewalDate: settled.renewalDate,
        addedCredits: settled.addedCredits,
        totalCreditsAfter: settled.totalCreditsAfter,
      };
    },
    onSucceeded: (input) => settleSucceededMonthlyUpgrade(options, tenantId, input),
  });
}
