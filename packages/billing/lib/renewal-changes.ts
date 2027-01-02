import type { TenantTransaction } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import type { TenantId } from "@acme/ids";
import { lockAccount } from "./accounts.ts";
import type { PlanCatalog } from "./catalog-types.ts";
import type { DodoSettings } from "./dodo-client.ts";
import { deleteDodoScheduledChange, scheduleDodoPlanChange } from "./dodo-plan-changes.ts";
import {
  pendingPlanChangeColumns,
  readPendingChangeForSub,
  upsertPendingPlanChangeRow,
  type PendingPlanChangeRow,
} from "./pending-change-store.ts";
import { parseRequestKey, type ScheduledChangeBaseOptions } from "./plan-change-types.ts";
import {
  checkSchedulableSubscription,
  deletePendingIfUnchanged,
  idempotencyKeyForRow,
  parsePendingResult,
  readRemovablePendingChange,
  refuseRenewal,
  resolveRenewalOffer,
  toPublicPending,
  type ActiveRenewalSubscription,
  type PendingRenewalChange,
  type RenewalChangeRefusal,
  type RenewalOffer,
} from "./renewal-change-store.ts";
import { readSubscriptionState } from "./subscription-state.ts";

export {
  markPendingChangeDroppedOnFailure,
  readPendingChange,
  type PendingRenewalChange,
  type RenewalChangeRefusal,
} from "./renewal-change-store.ts";
export { rescheduleDroppedChangeAfterRecovery, type RescheduleDroppedChangeResult } from "./renewal-recovery.ts";

export type RenewalChangeChoice = {
  /** Unique UUID per scheduling attempt. Reused on retry so Dodo and Lectern stay idempotent. */
  requestKey: string;
  planKey: string;
  intervalMonths: number;
};

export type ScheduleRenewalChangeResult =
  | { status: "ok"; pending: PendingRenewalChange }
  | { status: "refused"; reason: RenewalChangeRefusal };

export type RemovePendingChangeResult =
  | { status: "ok"; removed: boolean }
  | { status: "refused"; reason: "unavailable" };

export type RenewalChangeOptions = ScheduledChangeBaseOptions;

function checkExistingRenewalRequest(
  existing: PendingPlanChangeRow,
  choice: RenewalChangeChoice,
): PendingRenewalChange | undefined {
  const sameChoice =
    existing.kind === "renewal" &&
    existing.target_plan_key === choice.planKey &&
    existing.target_interval_months === choice.intervalMonths;
  if (!sameChoice) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["requestKey"] });
  const alreadyPending = toPublicPending(existing);
  return alreadyPending?.status === "pending" ? alreadyPending : undefined;
}

async function planRenewalSchedule(
  options: RenewalChangeOptions,
  tenantId: TenantId,
  input: { catalog: PlanCatalog; graceDays: number; requestKey: string; choice: RenewalChangeChoice },
) {
  return options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    const active = checkSchedulableSubscription(
      await readSubscriptionState(tx, { graceDays: input.graceDays, now: options.now() }),
    );
    if ("status" in active) return active;
    const existing = await readPendingChangeForSub(tx, active.subscriptionId);
    if (existing?.dodo_request_key === input.requestKey) {
      const alreadyPending = checkExistingRenewalRequest(existing, input.choice);
      if (alreadyPending !== undefined) return { status: "ok" as const, pending: alreadyPending };
    }
    const offer = resolveRenewalOffer(input.catalog, active, input.choice);
    if ("status" in offer) return offer;
    return { status: "call_dodo" as const, active, offer, snapshotRequestKey: existing?.dodo_request_key };
  });
}

type SaveRenewalInput = {
  current: ActiveRenewalSubscription;
  offer: RenewalOffer;
  requestKey: string;
  snapshotRequestKey: string | null | undefined;
  now: Date;
};

async function saveRenewalOrSuperseded(tx: TenantTransaction, input: SaveRenewalInput) {
  const existing = await readPendingChangeForSub(tx, input.current.subscriptionId);
  const matchesSnapshot =
    existing?.dodo_request_key === input.snapshotRequestKey || existing?.dodo_request_key === input.requestKey;
  if (!matchesSnapshot && existing !== undefined) {
    const winnerPublic = toPublicPending(existing);
    if (winnerPublic?.status === "pending") {
      return {
        status: "superseded" as const,
        dodoSubscriptionId: input.current.dodoSubscriptionId,
        winner: existing,
        pending: winnerPublic,
      };
    }
  }
  const [saved] = await upsertPendingPlanChangeRow(tx, {
    subscriptionId: input.current.subscriptionId,
    orderId: null,
    kind: "renewal",
    ...input.offer,
    effectiveAt: input.current.periodEnd,
    status: "pending",
    requestKey: input.requestKey,
    now: input.now,
    returning: pendingPlanChangeColumns,
  });
  return { status: "ok" as const, pending: parsePendingResult(saved) };
}

async function persistRenewalSchedule(
  options: RenewalChangeOptions,
  tenantId: TenantId,
  input: {
    graceDays: number;
    requestKey: string;
    plan: {
      active: ActiveRenewalSubscription;
      offer: RenewalOffer;
      snapshotRequestKey: string | null | undefined;
    };
  },
) {
  return options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    const now = options.now();
    const current = checkSchedulableSubscription(
      await readSubscriptionState(tx, { graceDays: input.graceDays, now }),
    );
    if ("status" in current) return { status: "refused" as const, reason: current.reason };
    return saveRenewalOrSuperseded(tx, {
      current,
      offer: input.plan.offer,
      requestKey: input.requestKey,
      snapshotRequestKey: input.plan.snapshotRequestKey,
      now,
    });
  });
}

/**
 * Schedules a downgrade or shorter billing interval for the next renewal using a 3-phase pattern
 * so no database lock is held while calling Dodo.
 */
export async function scheduleRenewalChange(
  options: RenewalChangeOptions,
  tenantId: TenantId,
  choice: RenewalChangeChoice,
): Promise<ScheduleRenewalChangeResult> {
  const requestKey = parseRequestKey(choice.requestKey);
  if (options.selling === undefined) return refuseRenewal("unavailable");
  const catalog = await options.catalog();
  const graceDays = options.graceDays ?? catalog.graceDays ?? 0;
  const { dodo } = options.selling;
  const plan = await planRenewalSchedule(options, tenantId, { catalog, graceDays, requestKey, choice });
  if (plan.status !== "call_dodo") return plan;
  await scheduleDodoPlanChange(
    dodo,
    {
      subscriptionId: plan.active.dodoSubscriptionId,
      productId: plan.offer.productId,
      effectiveAt: plan.active.periodEnd,
      idempotencyKey: `renewal-${plan.active.subscriptionId}-${requestKey}`,
    },
    AbortSignal.timeout(dodo.deadlineMs),
  );
  const persisted = await persistRenewalSchedule(options, tenantId, { graceDays, requestKey, plan });
  if (persisted.status !== "superseded") return persisted;
  await scheduleDodoPlanChange(
    dodo,
    {
      subscriptionId: persisted.dodoSubscriptionId,
      productId: persisted.winner.target_dodo_product_id,
      effectiveAt: persisted.winner.effective_at,
      idempotencyKey: idempotencyKeyForRow(persisted.winner),
    },
    AbortSignal.timeout(dodo.deadlineMs),
  );
  return { status: "ok", pending: persisted.pending };
}

async function restoreReplacementInDodo(
  dodo: DodoSettings,
  dodoSubscriptionId: string,
  outcome: { removed: true } | { removed: false; replacement: PendingPlanChangeRow | undefined },
): Promise<void> {
  if (
    outcome.removed ||
    outcome.replacement === undefined ||
    outcome.replacement.kind === "upgrade" ||
    outcome.replacement.status !== "pending"
  ) {
    return;
  }
  await scheduleDodoPlanChange(
    dodo,
    {
      subscriptionId: dodoSubscriptionId,
      productId: outcome.replacement.target_dodo_product_id,
      effectiveAt: outcome.replacement.effective_at,
      idempotencyKey: idempotencyKeyForRow(outcome.replacement),
    },
    AbortSignal.timeout(dodo.deadlineMs),
  );
}

/** Cancels the pending renewal or price change in Dodo and removes its row in Lectern. */
export async function removePendingChange(
  options: RenewalChangeOptions,
  tenantId: TenantId,
  requestKey: string,
): Promise<RemovePendingChangeResult> {
  const validKey = parseRequestKey(requestKey);
  if (options.selling === undefined) return { status: "refused", reason: "unavailable" };
  const { dodo } = options.selling;
  const target = await options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    return readRemovablePendingChange(tx);
  });
  if (target === undefined) return { status: "ok", removed: false };
  await deleteDodoScheduledChange(
    dodo,
    target.dodoSubscriptionId,
    `remove-renewal-${target.subscriptionId}-${validKey}`,
    AbortSignal.timeout(dodo.deadlineMs),
  );
  const outcome = await options.database.withTenant(tenantId, async (tx) => {
    await lockAccount(tx);
    return deletePendingIfUnchanged(tx, target);
  });
  await restoreReplacementInDodo(dodo, target.dodoSubscriptionId, outcome);
  return { status: "ok", removed: outcome.removed };
}
