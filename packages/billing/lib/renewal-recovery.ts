import type { TenantId } from "@acme/ids";
import { lockAccount } from "./accounts.ts";
import type { PlanCatalog } from "./catalog-types.ts";
import { scheduleDodoPlanChange } from "./dodo-plan-changes.ts";
import { pendingPlanChangeColumns, updatePendingRenewalTarget } from "./pending-change-store.ts";
import type { ScheduledChangeBaseOptions } from "./plan-change-types.ts";
import {
  parsePendingResult,
  readDroppedPendingChange,
  refreshOfferFromCatalog,
  type PendingRenewalChange,
  type RenewalOffer,
} from "./renewal-change-store.ts";
import { readSubscriptionState } from "./subscription-state.ts";

export type RescheduleDroppedChangeResult =
  | { status: "rescheduled"; pending: PendingRenewalChange }
  | { status: "skipped"; reason: "unavailable" | "not_active" | "no_dropped_change" };

type RenewalChangeOptions = ScheduledChangeBaseOptions;

async function planDroppedReschedule(
  options: RenewalChangeOptions,
  tenantId: TenantId,
  catalog: PlanCatalog,
  graceDays: number,
) {
  return options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    const subState = await readSubscriptionState(tx, { graceDays, now: options.now() });
    if (
      subState.state !== "active" ||
      subState.subscriptionId === undefined ||
      subState.dodoSubscriptionId === undefined ||
      subState.periodEnd === undefined
    ) {
      return { status: "skipped" as const, reason: "not_active" as const };
    }
    const dropped = await readDroppedPendingChange(tx, subState.subscriptionId);
    if (dropped === undefined) return { status: "skipped" as const, reason: "no_dropped_change" as const };
    return {
      status: "call_dodo" as const,
      droppedId: dropped.id,
      snapshotRequestKey: dropped.dodo_request_key,
      dodoSubscriptionId: subState.dodoSubscriptionId,
      periodEnd: subState.periodEnd,
      offer: refreshOfferFromCatalog(catalog, dropped),
    };
  });
}

type DroppedReschedulePlan = {
  droppedId: string;
  snapshotRequestKey: string | null;
  offer: RenewalOffer;
};

async function persistDroppedReschedule(
  options: RenewalChangeOptions,
  tenantId: TenantId,
  input: { graceDays: number; newRequestKey: string; plan: DroppedReschedulePlan },
): Promise<RescheduleDroppedChangeResult> {
  return options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    const now = options.now();
    const subState = await readSubscriptionState(tx, { graceDays: input.graceDays, now });
    if (subState.state !== "active" || subState.subscriptionId === undefined || subState.periodEnd === undefined) {
      return { status: "skipped", reason: "not_active" };
    }
    const [updated] = await updatePendingRenewalTarget(tx, {
      id: input.plan.droppedId,
      ...input.plan.offer,
      effectiveAt: subState.periodEnd,
      requestKey: input.newRequestKey,
      now,
      expectedStatus: "failed",
      expectedRequestKey: input.plan.snapshotRequestKey,
      returning: pendingPlanChangeColumns,
    });
    if (updated === undefined) return { status: "skipped", reason: "no_dropped_change" };
    return { status: "rescheduled", pending: parsePendingResult(updated) };
  });
}

/** Reschedules a dropped change for the following renewal date after recovery. */
export async function rescheduleDroppedChangeAfterRecovery(
  options: RenewalChangeOptions,
  tenantId: TenantId,
): Promise<RescheduleDroppedChangeResult> {
  if (options.selling === undefined) return { status: "skipped", reason: "unavailable" };
  const catalog = await options.catalog();
  const graceDays = options.graceDays ?? catalog.graceDays ?? 0;
  const newRequestKey = (options.newId ?? (() => crypto.randomUUID()))();
  const { dodo } = options.selling;
  const plan = await planDroppedReschedule(options, tenantId, catalog, graceDays);
  if (plan.status !== "call_dodo") return plan;
  await scheduleDodoPlanChange(
    dodo,
    {
      subscriptionId: plan.dodoSubscriptionId,
      productId: plan.offer.productId,
      effectiveAt: plan.periodEnd,
      idempotencyKey: `reschedule-${plan.droppedId}-${plan.periodEnd.toISOString()}`,
    },
    AbortSignal.timeout(dodo.deadlineMs),
  );
  return persistDroppedReschedule(options, tenantId, { graceDays, newRequestKey, plan });
}
