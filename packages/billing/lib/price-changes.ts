import type { TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { lockAccount } from "./accounts.ts";
import type { PlanCatalog } from "./catalog-types.ts";
import type { DodoSettings } from "./dodo-client.ts";
import { deleteDodoScheduledChange, scheduleDodoPlanChange } from "./dodo-plan-changes.ts";
import {
  deletePendingChangeById,
  readPendingChangeForSub,
  updatePendingRenewalTarget,
  upsertPendingPlanChangeRow,
  type PendingPlanChangeRow,
} from "./pending-change-store.ts";
import { findCatalogOffer, type CatalogOffer } from "./plan-change-types.ts";
import {
  checkEligibleSubscription,
  planCurrentPlan,
  planCustomerRenewal,
  queuePriceNotice,
  readCurrentTerm,
  type PlanCommon,
  type PriceChangeOptions,
  type PriceChangeResult,
  type ReconcilePlan,
  type TermSnapshot,
} from "./price-change-plan.ts";

export {
  priceChangeEmailKey,
  type PriceChangeEmailKeyInput,
  type PriceChangeOptions,
  type PriceChangeResult,
  type PriceChangeSkipReason,
  type PriceChangingEmailPayload,
} from "./price-change-plan.ts";

const isActiveUpgrade = (existing: { kind: string; status: string } | undefined) =>
  existing?.kind === "upgrade" && (existing.status === "pending" || existing.status === "requires_action");

const activeRenewalRow = (existing: PendingPlanChangeRow | undefined) =>
  existing?.kind === "renewal" && (existing.status === "pending" || existing.status === "failed")
    ? existing
    : undefined;

function buildPlanTarget(
  term: {
    plan_key: string;
    interval_months: number;
    usd_cents: number;
    tax_included: boolean;
    monthly_credits: number;
  },
  renewal: PendingPlanChangeRow | undefined,
  catalog: PlanCatalog,
): { target: CatalogOffer; baseline: TermSnapshot } | undefined {
  // Intentionally ignores `plan.visible`: hiding a plan must not change its existing subscribers.
  const target = findCatalogOffer(catalog, {
    planKey: renewal !== undefined ? renewal.target_plan_key : term.plan_key,
    intervalMonths: renewal !== undefined ? renewal.target_interval_months : term.interval_months,
    requireVisible: false,
  });
  if (target === undefined) return undefined;
  const baseline: TermSnapshot =
    renewal !== undefined
      ? {
          usdCents: renewal.target_usd_cents,
          taxIncluded: renewal.target_tax_included,
          monthlyCredits: renewal.target_monthly_credits,
        }
      : { usdCents: term.usd_cents, taxIncluded: term.tax_included, monthlyCredits: term.monthly_credits };
  return { target, baseline };
}

async function buildPlanInTx(
  tx: TenantTransaction,
  options: PriceChangeOptions,
  input: { catalog: PlanCatalog; graceDays: number; requestKey: string },
): Promise<ReconcilePlan> {
  await lockAccount(tx);
  const now = options.now();
  const eligible = await checkEligibleSubscription(tx, input.graceDays, now);
  if (!eligible.ok) return { kind: "done", result: { status: "skipped", reason: eligible.reason } };
  const term = await readCurrentTerm(tx, eligible.subscriptionId);
  if (term === undefined) return { kind: "done", result: { status: "skipped", reason: "no_subscription" } };
  const existing = await readPendingChangeForSub(tx, eligible.subscriptionId);
  if (isActiveUpgrade(existing)) return { kind: "done", result: { status: "skipped", reason: "upgrade_pending" } };
  const renewal = activeRenewalRow(existing);
  const resolved = buildPlanTarget(term, renewal, input.catalog);
  if (resolved === undefined) return { kind: "done", result: { status: "skipped", reason: "no_published_price" } };
  const common: PlanCommon = {
    subscriptionId: eligible.subscriptionId,
    dodoSubscriptionId: eligible.dodoSubscriptionId,
    periodEnd: term.ends_at,
    ...resolved,
    requestKey: input.requestKey,
    snapshotId: existing?.id,
    snapshotRequestKey: existing?.dodo_request_key,
  };
  return renewal !== undefined
    ? planCustomerRenewal(tx, options, { common, existing: renewal, now })
    : planCurrentPlan(tx, options, { common, existing, now });
}

async function applyDodoPriceChange(dodo: DodoSettings, plan: Exclude<ReconcilePlan, { kind: "done" }>) {
  if (plan.kind === "delete_in_dodo") {
    await deleteDodoScheduledChange(
      dodo,
      plan.dodoSubscriptionId,
      `remove-price-${plan.existingId}-${plan.requestKey}`,
      AbortSignal.timeout(dodo.deadlineMs),
    );
    return;
  }
  await scheduleDodoPlanChange(
    dodo,
    {
      subscriptionId: plan.dodoSubscriptionId,
      productId: plan.productId,
      effectiveAt: plan.periodEnd,
      idempotencyKey: plan.idempotencyKey,
    },
    AbortSignal.timeout(dodo.deadlineMs),
  );
}

async function writeScheduledPriceChange(
  tx: TenantTransaction,
  options: PriceChangeOptions,
  plan: Extract<ReconcilePlan, { kind: "schedule_in_dodo" }>,
  now: Date,
): Promise<PriceChangeResult> {
  if (plan.mode === "renewal" && plan.existingId !== undefined) {
    await updatePendingRenewalTarget(tx, {
      id: plan.existingId,
      ...plan.target,
      productId: plan.productId,
      effectiveAt: plan.periodEnd,
      requestKey: plan.requestKey,
      now,
    });
  } else {
    await upsertPendingPlanChangeRow(tx, {
      subscriptionId: plan.subscriptionId,
      orderId: null,
      kind: "price_change",
      ...plan.target,
      productId: plan.productId,
      effectiveAt: plan.periodEnd,
      status: "pending",
      requestKey: plan.requestKey,
      now,
    });
  }
  const emailQueued = plan.shouldQueueNotice ? await queuePriceNotice(options, tx, plan) : false;
  return { status: plan.wasDropped ? "rescheduled" : "scheduled", kind: plan.mode, emailQueued };
}

const matchesPlanSnapshot = (
  existing: PendingPlanChangeRow | undefined,
  plan: Pick<PlanCommon, "snapshotId" | "snapshotRequestKey">,
) =>
  existing?.id === plan.snapshotId &&
  (existing?.dodo_request_key ?? undefined) === (plan.snapshotRequestKey ?? undefined);

async function persistPriceChange(
  tx: TenantTransaction,
  options: PriceChangeOptions,
  plan: Exclude<ReconcilePlan, { kind: "done" }>,
  graceDays: number,
): Promise<PriceChangeResult> {
  await lockAccount(tx);
  const now = options.now();
  const eligible = await checkEligibleSubscription(tx, graceDays, now);
  if (!eligible.ok) return { status: "skipped", reason: eligible.reason };
  const existing = await readPendingChangeForSub(tx, eligible.subscriptionId);
  if (isActiveUpgrade(existing)) return { status: "skipped", reason: "upgrade_pending" };
  if (!matchesPlanSnapshot(existing, plan)) return { status: "unchanged" };
  if (plan.kind === "delete_in_dodo") {
    await deletePendingChangeById(tx, plan.existingId);
    if (!plan.shouldQueueNotice) return { status: "removed_rollback" };
    return { status: "credits_notice_only", emailQueued: await queuePriceNotice(options, tx, plan) };
  }
  return writeScheduledPriceChange(tx, options, plan, now);
}

async function deliverIfQueued(
  options: PriceChangeOptions,
  tenantId: TenantId,
  result: PriceChangeResult,
): Promise<PriceChangeResult> {
  if ("emailQueued" in result && result.emailQueued && options.deliverNotices !== undefined) {
    await options.deliverNotices(tenantId);
  }
  return result;
}

/**
 * Compares one tenant's next renewing subscription with the published catalog price and monthly credits.
 * Uses a 3-phase pattern so no database lock is held while calling Dodo.
 */
export async function reconcilePriceChangeForTenant(
  options: PriceChangeOptions,
  tenantId: TenantId,
): Promise<PriceChangeResult> {
  if (options.selling === undefined) return { status: "skipped", reason: "unavailable" };
  const catalog = await options.catalog();
  const graceDays = options.graceDays ?? catalog.graceDays ?? 0;
  const requestKey = (options.newId ?? (() => crypto.randomUUID()))();
  const plan = await options.database.withTenant(tenantId, (tx) =>
    buildPlanInTx(tx, options, { catalog, graceDays, requestKey }),
  );
  if (plan.kind === "done") return deliverIfQueued(options, tenantId, plan.result);
  await applyDodoPriceChange(options.selling.dodo, plan);
  const result = await options.database.withTenant(tenantId, (tx) =>
    persistPriceChange(tx, options, plan, graceDays),
  );
  return deliverIfQueued(options, tenantId, result);
}
