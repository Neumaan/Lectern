import type { Database, TenantTransaction } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { autoResolveMatchingCase } from "./billing-report.ts";
import type { DodoSettings } from "./dodo-client.ts";
import { cancelDodoSubscription } from "./dodo-records.ts";
import {
  applyInTenant,
  fetchPurchase,
  type AccessEndedNotifier,
  type SyncContext,
  type TenantSyncOutcome,
} from "./sync-apply.ts";
import { recordMismatch, type SyncTarget, type WebhookRecord } from "./sync-store.ts";

export type { AccessEndedNotifier, SyncTarget, WebhookRecord };

export type SyncResult =
  | { status: "synced" }
  | { status: "stale" }
  | { status: "mismatch"; kind: "unknown_purchase" | "second_subscription" | "unknown_renewal_product" };

export type SyncOptions = AccessEndedNotifier & {
  database: Pick<Database, "withTenant">;
  operationsTenantId: TenantId;
  dodo: DodoSettings;
  deadlineMs: number;
  now: () => Date;
};

async function resolveGraceDays(graceDays: AccessEndedNotifier["graceDays"]): Promise<number> {
  return typeof graceDays === "function" ? graceDays() : (graceDays ?? 0);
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

async function resolveCaseRefs(
  tx: TenantTransaction,
  operationsTenantId: TenantId,
  input: {
    kind: "unknown_purchase" | "unknown_renewal_product" | "second_subscription";
    refs: Iterable<string>;
    now: Date;
  },
): Promise<void> {
  for (const dodoReference of input.refs) {
    await autoResolveMatchingCase(tx, operationsTenantId, {
      kind: input.kind,
      dodoReference,
      now: input.now,
    });
  }
}

async function resolveReconciledMismatches(
  database: Pick<Database, "withTenant">,
  operationsTenantId: TenantId,
  input: { ctx: SyncContext; appliedSubscriptionId: string | undefined; resolvedAt: Date },
): Promise<void> {
  const paymentRefs = new Set([input.ctx.target.id, ...input.ctx.fetched.payments.map((p) => p.paymentId)]);
  const unknownPurchaseRefs = new Set(paymentRefs);
  if (input.appliedSubscriptionId !== undefined) unknownPurchaseRefs.add(input.appliedSubscriptionId);
  await database.withTenant(operationsTenantId, async (tx) => {
    await resolveCaseRefs(tx, operationsTenantId, {
      kind: "unknown_purchase",
      refs: unknownPurchaseRefs,
      now: input.resolvedAt,
    });
    await resolveCaseRefs(tx, operationsTenantId, {
      kind: "unknown_renewal_product",
      refs: paymentRefs,
      now: input.resolvedAt,
    });
    if (input.appliedSubscriptionId !== undefined) {
      await resolveCaseRefs(tx, operationsTenantId, {
        kind: "second_subscription",
        refs: [input.appliedSubscriptionId],
        now: input.resolvedAt,
      });
    }
  });
}

async function handleReversalFollowUp(
  options: SyncOptions,
  tenantId: TenantId,
  outcome: TenantSyncOutcome,
): Promise<void> {
  if ("partialRefunds" in outcome && outcome.partialRefunds !== undefined) {
    for (const mismatch of outcome.partialRefunds) {
      await recordMismatch(
        options.database,
        options.operationsTenantId,
        { ...mismatch, accountTenantId: tenantId },
        { now: options.now() },
      );
    }
  }
  if (!("stopRenewal" in outcome) || outcome.stopRenewal === undefined) return;
  const { dodoSubscriptionId, paymentId } = outcome.stopRenewal;
  const cancelled = await cancelDodoSubscription(
    options.dodo,
    dodoSubscriptionId,
    `reverse-stop-${dodoSubscriptionId}-${paymentId}`,
    AbortSignal.timeout(options.deadlineMs),
  );
  if (!cancelled) return;
  await options.database.withTenant(tenantId, (tx) =>
    tx.execute(
      `UPDATE app.subscriptions SET dodo_status = 'cancelled'
        WHERE tenant_id = app.current_tenant_id() AND dodo_subscription_id = $1`,
      [dodoSubscriptionId],
    ),
  );
}

const didQueueNotice = (outcome: TenantSyncOutcome) =>
  (outcome.status === "synced" || outcome.status === "mismatch") && outcome.noticeQueued === true;

async function finalizeSyncOutcome(
  options: SyncOptions,
  input: { ctx: SyncContext; outcome: TenantSyncOutcome; targetId: string; webhook?: WebhookRecord | undefined },
): Promise<SyncResult> {
  const { ctx, outcome, targetId, webhook } = input;
  await handleReversalFollowUp(options, ctx.tenantId, outcome);
  if (outcome.status === "synced") {
    await resolveReconciledMismatches(options.database, options.operationsTenantId, {
      ctx,
      appliedSubscriptionId: outcome.appliedSubscriptionId,
      resolvedAt: options.now(),
    });
  }
  const result =
    outcome.status === "unknown_order" || outcome.status === "mismatch"
      ? await recordOutcomeMismatch(options, outcome, { targetId, webhook })
      : { status: outcome.status };
  if (didQueueNotice(outcome)) await options.deliverNotices?.(ctx.tenantId);
  return result;
}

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
    await recordMismatch(
      database,
      operationsTenantId,
      { kind: "unknown_purchase", reference: target.id },
      { webhook, now: now() },
    );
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
  return finalizeSyncOutcome(options, { ctx, outcome, targetId: target.id, webhook });
}
