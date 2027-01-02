import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { readDodo, type DodoSettings } from "./dodo-client.ts";
import { cancelDodoSubscription, listCustomerPayments } from "./dodo-records.ts";
import {
  readTenantDueWork,
  type DailyRunOptions,
  type TenantDueSub,
  type TenantDueWork,
  type TenantRunCounters,
} from "./daily-run-store.ts";
import { errorSummary } from "./error-summary.ts";
import { endExpiredGrace } from "./subscription-state.ts";
import { syncPurchase, type SyncOptions } from "./sync.ts";
import { readWallet } from "./wallet.ts";

const paymentIdItemSchema = z.object({ payment_id: z.string().min(1).max(200) });
const paymentIdListSchema = z.object({ items: z.array(paymentIdItemSchema) });

async function listRecentPaymentIds(
  dodo: DodoSettings,
  resource: "refunds" | "disputes",
  since: Date,
  signal: AbortSignal,
): Promise<string[]> {
  const query = encodeURIComponent(since.toISOString());
  const page = await readDodo(dodo, {
    path: `/${resource}?created_at_gte=${query}`,
    schema: paymentIdListSchema,
    signal,
  });
  return page.items.map((item) => item.payment_id);
}

async function fetchIdsSafely(
  options: DailyRunOptions,
  input: {
    label: string;
    refundsSince: Date;
    fetcher: (since: Date, signal: AbortSignal) => Promise<string[]>;
  },
): Promise<{ ids: string[]; failed: boolean }> {
  try {
    return {
      ids: await input.fetcher(input.refundsSince, AbortSignal.timeout(options.deadlineMs)),
      failed: false,
    };
  } catch (error) {
    options.logger?.warn({ errCode: errorSummary(error) }, input.label);
    return { ids: [], failed: true };
  }
}

export async function syncReversedPayments(
  options: DailyRunOptions,
  syncOpts: SyncOptions,
  refundsSince: Date,
): Promise<{ synced: number; listFailed: boolean }> {
  const refundRes = await fetchIdsSafely(options, {
    label: "Daily billing refund list failed",
    refundsSince,
    fetcher:
      options.listRecentRefunds ??
      ((since, signal) => listRecentPaymentIds(options.dodo, "refunds", since, signal)),
  });
  const disputeRes = await fetchIdsSafely(options, {
    label: "Daily billing dispute list failed",
    refundsSince,
    fetcher:
      options.listRecentDisputes ??
      ((since, signal) => listRecentPaymentIds(options.dodo, "disputes", since, signal)),
  });
  const paymentIds = new Set([...refundRes.ids, ...disputeRes.ids]);
  let synced = 0;
  for (const paymentId of paymentIds) {
    try {
      await syncPurchase(syncOpts, { kind: "payment", id: paymentId });
      synced += 1;
    } catch (error) {
      options.logger?.warn(
        { errCode: errorSummary(error), paymentId },
        "Daily billing reversed payment sync failed",
      );
    }
  }
  return { synced, listFailed: refundRes.failed || disputeRes.failed };
}

async function cancelPendingEndedSub(
  options: DailyRunOptions,
  tenantId: TenantId,
  sub: TenantDueSub,
): Promise<boolean> {
  const confirmed = await cancelDodoSubscription(
    options.dodo,
    sub.dodo_subscription_id,
    `end-cancel-${sub.id}`,
    AbortSignal.timeout(options.deadlineMs),
  );
  if (!confirmed) return false;
  await options.database.withTenant(tenantId, (tx) =>
    tx.execute(
      `UPDATE app.subscriptions SET dodo_status = 'cancelled'
        WHERE tenant_id = app.current_tenant_id() AND id = $1`,
      [sub.id],
    ),
  );
  return true;
}

async function syncOrderTarget(
  syncOpts: SyncOptions,
  order: TenantDueWork["openOrders"][number],
  state: { unlinkedOrderIds: Set<string>; syncedPaymentIds: Set<string>; syncedSubIds: Set<string> },
): Promise<boolean> {
  if (order.dodo_payment_id !== null) {
    if (state.syncedPaymentIds.has(order.dodo_payment_id)) return false;
    state.syncedPaymentIds.add(order.dodo_payment_id);
    await syncPurchase(syncOpts, { kind: "payment", id: order.dodo_payment_id });
    return true;
  }
  const subId = order.payment_subscription_id ?? order.dodo_subscription_id;
  if (subId === null) {
    state.unlinkedOrderIds.add(order.id);
    return false;
  }
  if (state.syncedSubIds.has(subId)) return false;
  state.syncedSubIds.add(subId);
  await syncPurchase(syncOpts, { kind: "subscription", id: subId });
  return true;
}

async function syncLinkedOpenOrders(
  syncOpts: SyncOptions,
  orders: TenantDueWork["openOrders"],
): Promise<{ synced: number; unlinkedOrderIds: Set<string>; syncedPaymentIds: Set<string> }> {
  let synced = 0;
  const state = {
    unlinkedOrderIds: new Set<string>(),
    syncedPaymentIds: new Set<string>(),
    syncedSubIds: new Set<string>(),
  };
  for (const order of orders) {
    if (await syncOrderTarget(syncOpts, order, state)) synced += 1;
  }
  return { synced, unlinkedOrderIds: state.unlinkedOrderIds, syncedPaymentIds: state.syncedPaymentIds };
}

async function syncUnlinkedOpenOrders(
  options: DailyRunOptions,
  syncOpts: SyncOptions,
  input: {
    tenantId: TenantId;
    dodoCustomerId: string;
    unlinkedOrderIds: Set<string>;
    syncedPaymentIds: Set<string>;
  },
): Promise<number> {
  const readCustomerPayments =
    options.listCustomerPayments ??
    ((customerId: string, signal: AbortSignal) => listCustomerPayments(options.dodo, customerId, signal));
  const payments = await readCustomerPayments(input.dodoCustomerId, AbortSignal.timeout(options.deadlineMs));
  let synced = 0;
  for (const payment of payments) {
    const ref = payment.reference;
    if (ref === undefined || ref.tenantId !== input.tenantId || !input.unlinkedOrderIds.has(ref.orderId)) continue;
    if (input.syncedPaymentIds.has(payment.paymentId)) continue;
    input.syncedPaymentIds.add(payment.paymentId);
    await syncPurchase(syncOpts, { kind: "payment", id: payment.paymentId });
    synced += 1;
  }
  return synced;
}

async function processDueSubscriptions(
  options: DailyRunOptions,
  syncOpts: SyncOptions,
  tenantId: TenantId,
  input: { dueSubs: TenantDueWork["dueSubs"]; graceDays: number },
): Promise<{ syncedSubscriptions: number; endedSubscriptions: number }> {
  let syncedSubscriptions = 0;
  let endedSubscriptions = 0;
  for (const sub of input.dueSubs) {
    await syncPurchase(syncOpts, { kind: "subscription", id: sub.dodo_subscription_id });
    syncedSubscriptions += 1;
    if (sub.ended_at !== null && sub.dodo_status !== "cancelled") {
      if (await cancelPendingEndedSub(options, tenantId, sub)) endedSubscriptions += 1;
    } else if (sub.ended_at === null) {
      const ended = await endExpiredGrace(
        { database: options.database, dodo: options.dodo, deadlineMs: options.deadlineMs, now: options.now },
        tenantId,
        input.graceDays,
      );
      if (ended.ended) endedSubscriptions += 1;
    }
  }
  return { syncedSubscriptions, endedSubscriptions };
}

export async function processDueTenant(
  options: DailyRunOptions,
  syncOpts: SyncOptions,
  tenantId: TenantId,
  ctx: { runStartedAt: Date; openOrderSince: Date; graceDays: number },
): Promise<TenantRunCounters> {
  const work = await options.database.withTenant(tenantId, (tx) =>
    readTenantDueWork(tx, ctx.runStartedAt, ctx.openOrderSince),
  );
  const subCounts = await processDueSubscriptions(options, syncOpts, tenantId, {
    dueSubs: work.dueSubs,
    graceDays: ctx.graceDays,
  });
  const linked = await syncLinkedOpenOrders(syncOpts, work.openOrders);
  const unlinkedSynced =
    linked.unlinkedOrderIds.size > 0 && work.dodoCustomerId !== undefined
      ? await syncUnlinkedOpenOrders(options, syncOpts, {
          tenantId,
          dodoCustomerId: work.dodoCustomerId,
          unlinkedOrderIds: linked.unlinkedOrderIds,
          syncedPaymentIds: linked.syncedPaymentIds,
        })
      : 0;
  if (work.overdueHoldCount > 0) {
    await options.database.withTenant(tenantId, (tx) => readWallet(tx, options.now()));
  }
  const currentNow = options.now();
  await options.syncPriceChanges?.(tenantId, currentNow);
  await options.queueReminders?.(tenantId, currentNow);
  await options.retryStoppedBans?.(tenantId, currentNow);
  if (work.waitingEmailCount > 0) await options.deliverNotices?.(tenantId);
  return {
    syncedPayments: linked.synced + unlinkedSynced,
    syncedSubscriptions: subCounts.syncedSubscriptions,
    endedSubscriptions: subCounts.endedSubscriptions,
    releasedHolds: work.overdueHoldCount,
  };
}
