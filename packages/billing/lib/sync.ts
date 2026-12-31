import { recordWebhookEventOnce, type Database, type TenantTransaction } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { lockAccount } from "./accounts.ts";
import type { DodoSettings } from "./dodo-client.ts";
import {
  readDodoPayment,
  readDodoSubscription,
  readSubscriptionPayments,
  type DodoPayment,
  type DodoSubscription,
  type OrderReference,
} from "./dodo-records.ts";
import { readSubscriptionState } from "./subscription-state.ts";
import {
  applyPackGrant,
  applyPlanGrant,
  lastReadSchema,
  liveSubSchema,
  markOrderPaid,
  orderTermsSchema,
  recordMismatch,
  upsertPayment,
  upsertSubscription,
  type OrderTerms,
  type SyncTarget,
  type WebhookRecord,
} from "./sync-store.ts";

export type { SyncTarget, WebhookRecord };

export type SyncResult =
  | { status: "synced" }
  | { status: "stale" }
  | { status: "mismatch"; kind: "unknown_purchase" | "second_subscription" | "unknown_renewal_product" };

export type AccessEndedNotifier = {
  /** Number of grace days (or a reader run outside any DB transaction). */
  graceDays?: number | (() => Promise<number>) | undefined;
  /** Runs inside the transaction that first finds paid access ended. Returns true when a notice was queued. */
  onAccessEnded?: ((tx: TenantTransaction, subscriptionId: string) => Promise<boolean>) | undefined;
  /** Runs after commit when `onAccessEnded` returned true. */
  deliverNotices?: ((tenantId: TenantId) => Promise<void>) | undefined;
};

export type SyncOptions = AccessEndedNotifier & {
  database: Pick<Database, "withTenant">;
  operationsTenantId: TenantId;
  dodo: DodoSettings;
  deadlineMs: number;
  now: () => Date;
};

type FetchedPurchase = {
  reference: OrderReference | undefined;
  subscription: DodoSubscription | undefined;
  payments: DodoPayment[];
};

type SyncContext = {
  tenantId: TenantId;
  orderId: string;
  target: SyncTarget;
  fetched: FetchedPurchase;
  webhook?: WebhookRecord | undefined;
  readStartedAt: Date;
  now: Date;
};

type TenantSyncOutcome =
  | { status: "synced"; noticeQueued?: boolean }
  | { status: "stale" }
  | { status: "unknown_order" }
  | {
      status: "mismatch";
      kind: "second_subscription" | "unknown_renewal_product";
      reference: string;
      accountTenantId: TenantId;
      noticeQueued?: boolean;
    };

async function fetchPurchase(
  dodo: DodoSettings,
  target: SyncTarget,
  signal: AbortSignal,
): Promise<FetchedPurchase> {
  if (target.kind === "payment") {
    const payment = await readDodoPayment(dodo, target.id, signal);
    if (payment === undefined) return { reference: undefined, subscription: undefined, payments: [] };
    const subscription = payment.subscriptionId
      ? await readDodoSubscription(dodo, payment.subscriptionId, signal)
      : undefined;
    return { reference: payment.reference ?? subscription?.reference, subscription, payments: [payment] };
  }
  const subscription = await readDodoSubscription(dodo, target.id, signal);
  if (subscription === undefined) return { reference: undefined, subscription: undefined, payments: [] };
  const payments = await readSubscriptionPayments(dodo, subscription.subscriptionId, signal);
  const reference = subscription.reference ?? payments.find((p) => p.reference)?.reference;
  return { reference, subscription, payments };
}

async function prepareOrderAndFreshness(
  tx: TenantTransaction,
  ctx: SyncContext,
): Promise<{ status: "unknown_order" } | { status: "stale" } | { status: "ready"; order: OrderTerms }> {
  const [tenantRow] = await tx.execute("SELECT 1 FROM app.tenants WHERE id = app.current_tenant_id()");
  if (tenantRow === undefined) return { status: "unknown_order" };
  await lockAccount(tx);
  const [orderRow] = await tx.execute(
    `SELECT id, kind, offer_key, interval_months, valid_days, usd_cents, tax_included, credits, dodo_product_id, settings_version
      FROM app.billing_orders WHERE tenant_id = app.current_tenant_id() AND id = $1`,
    [ctx.orderId],
  );
  if (orderRow === undefined) return { status: "unknown_order" };
  if (ctx.webhook !== undefined) {
    await recordWebhookEventOnce(tx, {
      tenantId: ctx.tenantId,
      provider: "dodo",
      eventId: ctx.webhook.eventId,
      eventType: ctx.webhook.eventType,
      payloadHash: ctx.webhook.payloadHash,
      payload: { targetKind: ctx.target.kind, targetId: ctx.target.id },
    });
  }
  const [readRow] = await tx.execute(
    "SELECT last_read_started_at FROM app.billing_accounts WHERE tenant_id = app.current_tenant_id()",
  );
  const lastRead = lastReadSchema.parse(readRow).last_read_started_at;
  if (lastRead !== null && ctx.readStartedAt.getTime() < lastRead.getTime()) return { status: "stale" };
  await tx.execute(
    "UPDATE app.billing_accounts SET last_read_started_at = $1 WHERE tenant_id = app.current_tenant_id()",
    [ctx.readStartedAt],
  );
  return { status: "ready", order: orderTermsSchema.parse(orderRow) };
}

async function maybeQueueAccessEnded(
  tx: TenantTransaction,
  notifier: AccessEndedNotifier,
  graceDays: number,
  now: Date,
): Promise<boolean> {
  if (notifier.onAccessEnded === undefined) return false;
  const state = await readSubscriptionState(tx, { graceDays, now });
  if (state.state !== "ended" || state.subscriptionId === undefined) return false;
  return notifier.onAccessEnded(tx, state.subscriptionId);
}

async function resolveGraceDays(graceDays: AccessEndedNotifier["graceDays"]): Promise<number> {
  return typeof graceDays === "function" ? graceDays() : (graceDays ?? 0);
}

async function findSecondSubscription(tx: TenantTransaction, subscriptionId: string, tenantId: TenantId) {
  const [liveRow] = await tx.execute(
    "SELECT id, dodo_subscription_id FROM app.subscriptions WHERE tenant_id = app.current_tenant_id() AND ended_at IS NULL LIMIT 1",
  );
  if (liveRow === undefined || liveSubSchema.parse(liveRow).dodo_subscription_id === subscriptionId) {
    return undefined;
  }
  return {
    status: "mismatch" as const,
    kind: "second_subscription" as const,
    reference: subscriptionId,
    accountTenantId: tenantId,
  };
}

async function applyInTenant(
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
  const { subscription } = ctx.fetched;
  if (subscription === undefined) return { status: "synced" };
  const conflict = await findSecondSubscription(tx, subscription.subscriptionId, ctx.tenantId);
  if (conflict !== undefined) return conflict;
  const subId = await upsertSubscription(tx, order.id, subscription);
  const applied =
    order.kind === "plan" && latestSucceeded !== undefined
      ? await applyPlanGrant(tx, { order, subId, sub: subscription, payment: latestSucceeded }, ctx.now)
      : {};
  const noticeQueued = await maybeQueueAccessEnded(tx, notifier, graceDays, ctx.now);
  if (applied.mismatch !== undefined) {
    return { status: "mismatch", ...applied.mismatch, accountTenantId: ctx.tenantId, noticeQueued };
  }
  return { status: "synced", noticeQueued };
}

async function recordOutcomeMismatch(
  options: Pick<SyncOptions, "database" | "operationsTenantId" | "now">,
  outcome: Extract<TenantSyncOutcome, { status: "unknown_order" | "mismatch" }>,
  reference: { targetId: string; webhook?: WebhookRecord | undefined },
): Promise<SyncResult> {
  const { database, operationsTenantId, now } = options;
  if (outcome.status === "unknown_order") {
    const mismatch = { kind: "unknown_purchase", reference: reference.targetId };
    await recordMismatch(database, operationsTenantId, mismatch, { webhook: reference.webhook, now: now() });
    return { status: "mismatch", kind: "unknown_purchase" };
  }
  const mismatch = {
    kind: outcome.kind,
    reference: outcome.reference,
    accountTenantId: outcome.accountTenantId,
  };
  await recordMismatch(database, operationsTenantId, mismatch, { now: now() });
  return { status: "mismatch", kind: outcome.kind };
}

const didQueueNotice = (outcome: TenantSyncOutcome) =>
  (outcome.status === "synced" || outcome.status === "mismatch") && outcome.noticeQueued === true;

/**
 * Syncs one payment or subscription from Dodo's current state into Lectern.
 * Reads Dodo outside any transaction, then locks the account and writes the result in one transaction.
 */
export async function syncPurchase(
  options: SyncOptions,
  target: SyncTarget,
  webhook?: WebhookRecord,
): Promise<SyncResult> {
  const { database, operationsTenantId, dodo, deadlineMs, now } = options;
  const readStartedAt = now();
  const fetched = await fetchPurchase(dodo, target, AbortSignal.timeout(deadlineMs));
  const parsedTenant = fetched.reference ? tenantIdSchema.safeParse(fetched.reference.tenantId) : undefined;
  if (!fetched.reference || !parsedTenant?.success) {
    const mismatch = { kind: "unknown_purchase", reference: target.id };
    await recordMismatch(database, operationsTenantId, mismatch, { webhook, now: now() });
    return { status: "mismatch", kind: "unknown_purchase" };
  }
  const ctx: SyncContext = {
    tenantId: parsedTenant.data,
    orderId: fetched.reference.orderId,
    target,
    fetched,
    webhook,
    readStartedAt,
    now: now(),
  };
  const graceDays = await resolveGraceDays(options.graceDays);
  const outcome = await database.withTenant(ctx.tenantId, (tx) => applyInTenant(tx, ctx, options, graceDays));
  const result =
    outcome.status === "unknown_order" || outcome.status === "mismatch"
      ? await recordOutcomeMismatch(options, outcome, { targetId: target.id, webhook })
      : { status: outcome.status };
  if (didQueueNotice(outcome)) await options.deliverNotices?.(ctx.tenantId);
  return result;
}
