import type { TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { addUtcMonths, terminalLostDisputeStatuses } from "./access.ts";
import { applyAnnualUpgrade } from "./annual-upgrade.ts";
import type { DodoPayment, DodoSubscription } from "./dodo-records.ts";
import type { OrderTerms } from "./orders.ts";
import { applyImmediateUpgrade } from "./plan-changes.ts";
import { bigintSchema } from "./pricing.ts";
import { markPendingChangeDroppedOnFailure } from "./renewal-changes.ts";
import {
  applyPaymentReversal,
  classifyDisputeState,
  classifyRefundState,
  type PartialRefundMismatch,
} from "./reversals.ts";
import { readSubscriptionState } from "./subscription-state.ts";
import {
  prepareOrderAndFreshness,
  type AccessEndedNotifier,
  type ReversalFollowUp,
  type SyncContext,
  type TenantSyncOutcome,
} from "./sync-fetch.ts";
import { applyPackGrant, applyPlanGrant } from "./sync-grants.ts";
import { liveSubSchema, markOrderPaid, upsertPayment, upsertSubscription } from "./sync-store.ts";

export {
  fetchPurchase,
  type AccessEndedNotifier,
  type SyncContext,
  type TenantSyncOutcome,
} from "./sync-fetch.ts";

const termIntervalSchema = z.object({ interval_months: bigintSchema });

const isValidSucceededPayment = (payment: DodoPayment) =>
  payment.status === "succeeded" &&
  classifyRefundState(payment.refunds) !== "full" &&
  classifyDisputeState(payment.disputes) !== "lost";

async function maybeQueueAccessEnded(
  tx: TenantTransaction,
  notifier: AccessEndedNotifier,
  graceDays: number,
  now: Date,
): Promise<boolean> {
  if (notifier.onAccessEnded === undefined) return false;
  const state = await readSubscriptionState(tx, { graceDays, now });
  return state.state !== "ended" || state.subscriptionId === undefined
    ? false
    : notifier.onAccessEnded(tx, state.subscriptionId);
}

const liveSubscriptionQuery = `
  SELECT s.id, s.dodo_subscription_id,
      EXISTS (
        SELECT 1 FROM app.payments AS p
        WHERE p.tenant_id = s.tenant_id
          AND (p.dodo_subscription_id = s.dodo_subscription_id OR p.order_id = s.order_id)
          AND p.status = 'succeeded'
          AND COALESCE(p.refund_status, '') <> 'full'
          AND NOT (COALESCE(p.dispute_status, '') = ANY($1::text[]))
      ) AS has_paid_payment
    FROM app.subscriptions AS s
    WHERE s.tenant_id = app.current_tenant_id() AND s.ended_at IS NULL
    LIMIT 1`;

async function findSecondSubscription(
  tx: TenantTransaction,
  ctx: { subscriptionId: string; tenantId: TenantId; hasValidIncomingPayment: boolean; now: Date },
): Promise<
  | { status: "ok" }
  | { status: "skip" }
  | { status: "mismatch"; kind: "second_subscription"; reference: string; accountTenantId: TenantId }
> {
  const [liveRow] = await tx.execute(liveSubscriptionQuery, [[...terminalLostDisputeStatuses]]);
  if (liveRow === undefined) return { status: "ok" };
  const live = liveSubSchema.parse(liveRow);
  if (live.dodo_subscription_id === ctx.subscriptionId) return { status: "ok" };
  if (live.has_paid_payment) {
    return {
      status: "mismatch",
      kind: "second_subscription",
      reference: ctx.subscriptionId,
      accountTenantId: ctx.tenantId,
    };
  }
  if (!ctx.hasValidIncomingPayment) return { status: "skip" };
  await tx.execute(
    `UPDATE app.subscriptions SET ended_at = $2
      WHERE tenant_id = app.current_tenant_id() AND id = $1 AND ended_at IS NULL`,
    [live.id, ctx.now],
  );
  return { status: "ok" };
}

async function applyUpgradeGrant(
  tx: TenantTransaction,
  input: { order: OrderTerms; subId: string; sub: DodoSubscription; payment: DodoPayment; now: Date },
): Promise<void> {
  const { order, subId, sub, payment, now } = input;
  const [priorTermRow] = await tx.execute(
    `SELECT interval_months FROM app.subscription_terms
      WHERE tenant_id = app.current_tenant_id() AND subscription_id = $1 AND dodo_payment_id <> $2
      ORDER BY ends_at DESC LIMIT 1`,
    [subId, payment.paymentId],
  );
  const priorMonths =
    priorTermRow === undefined
      ? (order.interval_months ?? 1)
      : termIntervalSchema.parse(priorTermRow).interval_months;
  if (priorMonths > 1) {
    await applyAnnualUpgrade(tx, { subscriptionId: subId, order, payment, now });
    return;
  }
  const newPeriodEnd = sub.periodEnd ?? addUtcMonths(order.created_at, order.interval_months ?? 1);
  await applyImmediateUpgrade(tx, { subscriptionId: subId, order, payment, newPeriodEnd, now });
}

async function applyReversals(
  tx: TenantTransaction,
  ctx: SyncContext,
  order: OrderTerms,
  sorted: DodoPayment[],
): Promise<ReversalFollowUp> {
  const partialRefunds: PartialRefundMismatch[] = [];
  let stopRenewal: { dodoSubscriptionId: string; paymentId: string } | undefined;
  for (const payment of sorted) {
    const reversal = await applyPaymentReversal(
      tx,
      { now: ctx.now },
      {
        paymentId: payment.paymentId,
        orderKind: order.kind,
        dodoSubscriptionId: payment.subscriptionId ?? ctx.fetched.subscription?.subscriptionId,
        refunds: payment.refunds,
        disputes: payment.disputes,
      },
    );
    if (reversal.mismatch !== undefined) partialRefunds.push(reversal.mismatch);
    if (reversal.stopRenewalInDodo && reversal.dodoSubscriptionId !== undefined) {
      stopRenewal = { dodoSubscriptionId: reversal.dodoSubscriptionId, paymentId: payment.paymentId };
    }
  }
  return { partialRefunds, stopRenewal };
}

async function applyOrderGrant(
  tx: TenantTransaction,
  input: {
    ctx: SyncContext;
    order: OrderTerms;
    subId: string;
    subscription: DodoSubscription;
    latestSucceeded: DodoPayment | undefined;
  },
): Promise<{ mismatch?: { kind: "unknown_renewal_product"; reference: string } }> {
  const { ctx, order, subId, subscription, latestSucceeded } = input;
  if (latestSucceeded === undefined) return {};
  if (order.kind === "plan") {
    return applyPlanGrant(tx, { order, subId, sub: subscription, payment: latestSucceeded }, ctx.now);
  }
  if (order.kind === "upgrade") {
    await applyUpgradeGrant(tx, { order, subId, sub: subscription, payment: latestSucceeded, now: ctx.now });
  }
  return {};
}

type SubscriptionSyncInput = {
  ctx: SyncContext;
  order: OrderTerms;
  subscription: DodoSubscription;
  sorted: DodoPayment[];
  latestSucceeded: DodoPayment | undefined;
  notifier: AccessEndedNotifier;
  graceDays: number;
};

async function dropPendingChangeIfPeriodFailed(
  tx: TenantTransaction,
  input: { subId: string; periodEnd: Date | undefined; sorted: DodoPayment[]; now: Date },
): Promise<void> {
  const { periodEnd, sorted, now, subId } = input;
  if (
    periodEnd !== undefined &&
    periodEnd <= now &&
    sorted.some((p) => p.status === "failed" && p.chargedAt >= periodEnd)
  ) {
    await markPendingChangeDroppedOnFailure(tx, subId, now);
  }
}

async function applySubscriptionSync(
  tx: TenantTransaction,
  input: SubscriptionSyncInput,
): Promise<TenantSyncOutcome> {
  const { ctx, order, subscription, sorted, latestSucceeded, notifier, graceDays } = input;
  const slot = await findSecondSubscription(tx, {
    subscriptionId: subscription.subscriptionId,
    tenantId: ctx.tenantId,
    hasValidIncomingPayment: sorted.some(isValidSucceededPayment),
    now: ctx.now,
  });
  if (slot.status === "mismatch") return slot;
  if (slot.status === "skip") {
    const followUp = await applyReversals(tx, ctx, order, sorted);
    return {
      status: "synced",
      noticeQueued: await maybeQueueAccessEnded(tx, notifier, graceDays, ctx.now),
      ...followUp,
    };
  }
  const subId = await upsertSubscription(tx, order.id, subscription);
  const applied = await applyOrderGrant(tx, { ctx, order, subId, subscription, latestSucceeded });
  const followUp = await applyReversals(tx, ctx, order, sorted);
  await dropPendingChangeIfPeriodFailed(tx, { subId, periodEnd: subscription.periodEnd, sorted, now: ctx.now });
  const noticeQueued = await maybeQueueAccessEnded(tx, notifier, graceDays, ctx.now);
  return applied.mismatch !== undefined
    ? { status: "mismatch", ...applied.mismatch, accountTenantId: ctx.tenantId, noticeQueued, ...followUp }
    : { status: "synced", noticeQueued, appliedSubscriptionId: subscription.subscriptionId, ...followUp };
}

export async function applyInTenant(
  tx: TenantTransaction,
  ctx: SyncContext,
  notifier: AccessEndedNotifier,
  graceDays: number,
): Promise<TenantSyncOutcome> {
  const gate = await prepareOrderAndFreshness(tx, ctx);
  if (gate.status !== "ready") return gate;
  const { order } = gate;
  const sorted = ctx.fetched.payments.toSorted((a, b) => a.chargedAt.getTime() - b.chargedAt.getTime());
  for (const payment of sorted) await upsertPayment(tx, order.id, payment);
  const latestSucceeded = sorted.findLast((payment) => payment.status === "succeeded");
  if (latestSucceeded !== undefined) {
    await markOrderPaid(tx, order.id, ctx.now);
    if (order.kind === "pack") await applyPackGrant(tx, { order, payment: latestSucceeded }, ctx.now);
  }
  if (ctx.fetched.subscription === undefined) {
    return { status: "synced", ...(await applyReversals(tx, ctx, order, sorted)) };
  }
  return applySubscriptionSync(tx, {
    ctx,
    order,
    subscription: ctx.fetched.subscription,
    sorted,
    latestSucceeded,
    notifier,
    graceDays,
  });
}
