import { recordWebhookEventOnce, type TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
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
import { orderTermsColumns, orderTermsSchema, type OrderTerms } from "./orders.ts";
import type { PartialRefundMismatch } from "./reversals.ts";
import { lastReadSchema, type SyncTarget, type WebhookRecord } from "./sync-store.ts";

export type AccessEndedNotifier = {
  /** Number of grace days (or a reader run outside any DB transaction). */
  graceDays?: number | (() => Promise<number>) | undefined;
  /** Runs inside the transaction that first finds paid access ended. Returns true when a notice was queued. */
  onAccessEnded?: ((tx: TenantTransaction, subscriptionId: string) => Promise<boolean>) | undefined;
  /** Runs after commit when `onAccessEnded` returned true. */
  deliverNotices?: ((tenantId: TenantId) => Promise<void>) | undefined;
};

export type FetchedPurchase = {
  reference: OrderReference | undefined;
  subscription: DodoSubscription | undefined;
  payments: DodoPayment[];
};

export type SyncContext = {
  tenantId: TenantId;
  orderId: string;
  target: SyncTarget;
  fetched: FetchedPurchase;
  webhook?: WebhookRecord | undefined;
  readStartedAt: Date;
  now: Date;
};

export type ReversalFollowUp = {
  partialRefunds?: PartialRefundMismatch[];
  stopRenewal?: { dodoSubscriptionId: string; paymentId: string } | undefined;
};

export type TenantSyncOutcome =
  | ({ status: "synced"; noticeQueued?: boolean; appliedSubscriptionId?: string } & ReversalFollowUp)
  | { status: "stale" }
  | { status: "unknown_order" }
  | ({
      status: "mismatch";
      kind: "second_subscription" | "unknown_renewal_product";
      reference: string;
      accountTenantId: TenantId;
      noticeQueued?: boolean;
    } & ReversalFollowUp);

const paymentIdRowSchema = z.object({ dodo_payment_id: z.string() });

export async function fetchPurchase(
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

async function hasUnseenTarget(tx: TenantTransaction, ctx: SyncContext): Promise<boolean> {
  if (ctx.target.kind === "payment") {
    const [row] = await tx.execute(
      "SELECT 1 FROM app.payments WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = $1",
      [ctx.target.id],
    );
    return row === undefined;
  }
  const [subRow] = await tx.execute(
    "SELECT 1 FROM app.subscriptions WHERE tenant_id = app.current_tenant_id() AND dodo_subscription_id = $1",
    [ctx.target.id],
  );
  if (subRow === undefined) return true;
  const paymentIds = ctx.fetched.payments.map((payment) => payment.paymentId);
  if (paymentIds.length === 0) return false;
  const existingRows = await tx.execute(
    `SELECT dodo_payment_id FROM app.payments
      WHERE tenant_id = app.current_tenant_id() AND dodo_payment_id = ANY($1::text[])`,
    [paymentIds],
  );
  const seen = new Set(existingRows.map((row) => paymentIdRowSchema.parse(row).dodo_payment_id));
  return paymentIds.some((id) => !seen.has(id));
}

export async function prepareOrderAndFreshness(
  tx: TenantTransaction,
  ctx: SyncContext,
): Promise<{ status: "unknown_order" } | { status: "stale" } | { status: "ready"; order: OrderTerms }> {
  const [tenantRow] = await tx.execute("SELECT 1 FROM app.tenants WHERE id = app.current_tenant_id()");
  if (tenantRow === undefined) return { status: "unknown_order" };
  await lockAccount(tx);
  const [orderRow] = await tx.execute(
    `SELECT ${orderTermsColumns} FROM app.billing_orders WHERE tenant_id = app.current_tenant_id() AND id = $1`,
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
  if (lastRead !== null && ctx.readStartedAt.getTime() < lastRead.getTime() && !(await hasUnseenTarget(tx, ctx))) {
    return { status: "stale" };
  }
  await tx.execute(
    `UPDATE app.billing_accounts
      SET last_read_started_at = GREATEST(COALESCE(last_read_started_at, $1), $1)
      WHERE tenant_id = app.current_tenant_id()`,
    [ctx.readStartedAt],
  );
  return { status: "ready", order: orderTermsSchema.parse(orderRow) };
}
