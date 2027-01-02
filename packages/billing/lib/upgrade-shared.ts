import type { TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { addUtcMonths } from "./access.ts";
import type { PlanCatalog } from "./catalog-types.ts";
import type { DodoSettings } from "./dodo-client.ts";
import {
  callDodoChangePlan,
  deleteDodoScheduledChange,
  resolveUpgradePayment,
  type DodoChangePlanOutcome,
  type DodoProrationBillingMode,
} from "./dodo-plan-changes.ts";
import type { DodoPayment } from "./dodo-records.ts";
import { prepareUpgradeOrder, recordActionRequiredUpgrade, recordFailedUpgrade } from "./plan-change-store.ts";
import {
  checkActiveUpgradeSubscription,
  parseRequestKey,
  refusePlanChange,
  resolveUpgradeOffer,
  type ActiveUpgradeSubscription,
  type MonthlyUpgradeChoice,
  type PlanChangeOptions,
  type PlanChangeRefusal,
  type UpgradeOffer,
  type UpgradeOrderRow,
  type UpgradePreviewChoice,
} from "./plan-change-types.ts";
import { readSubscriptionState } from "./subscription-state.ts";
import { readWallet } from "./wallet.ts";

export type UpgradePreviewContext<TExtra> = {
  now: Date;
  sub: ActiveUpgradeSubscription;
  keptCredits: number;
  offer: UpgradeOffer;
  dodo: DodoSettings;
  graceDays: number;
  extra: TExtra;
};

async function loadSellingUpgradeContext(
  options: PlanChangeOptions,
): Promise<
  | { status: "refused"; reason: PlanChangeRefusal }
  | { catalog: PlanCatalog; dodo: DodoSettings; graceDays: number; now: Date }
> {
  const catalog = await options.catalog();
  if (options.selling === undefined || !catalog.newSalesAllowed) return refusePlanChange("sales_closed");
  return {
    catalog,
    dodo: options.selling.dodo,
    graceDays: options.graceDays ?? catalog.graceDays ?? 0,
    now: options.now(),
  };
}

/** Reads the settled renewal date, wallet balance, and granted credits for an already-paid upgrade order. */
export function readAlreadyPaidUpgrade(
  options: PlanChangeOptions,
  tenantId: TenantId,
  input: {
    order: UpgradeOrderRow;
    graceDays: number;
    defaultIntervalMonths: number;
    readAddedCredits: (tx: TenantTransaction) => Promise<number>;
  },
): Promise<{ renewalDate: string; addedCredits: number; totalCreditsAfter: number }> {
  return options.database.withTenant(tenantId, async (tx) => {
    const now = options.now();
    const sub = await readSubscriptionState(tx, { graceDays: input.graceDays, now });
    const wallet = await readWallet(tx, now);
    const addedCredits = await input.readAddedCredits(tx);
    const renewalDate = (
      sub.periodEnd ??
      addUtcMonths(input.order.created_at, input.order.interval_months ?? input.defaultIntervalMonths)
    ).toISOString();
    return { renewalDate, addedCredits, totalCreditsAfter: wallet.available };
  });
}

/** Validates selling state, active subscription, wallet, and offer for an upgrade preview. */
export async function beginUpgradePreview<TExtra>(
  options: PlanChangeOptions,
  tenantId: TenantId,
  input: {
    choice: UpgradePreviewChoice;
    expectedKind: "upgrade_monthly" | "upgrade_annual";
    readExtra: (
      tx: TenantTransaction,
      sub: ActiveUpgradeSubscription,
      now: Date,
    ) => Promise<TExtra | { status: "refused"; reason: PlanChangeRefusal }>;
  },
): Promise<UpgradePreviewContext<TExtra> | { status: "refused"; reason: PlanChangeRefusal }> {
  const selling = await loadSellingUpgradeContext(options);
  if ("status" in selling) return selling;
  const { catalog, dodo, graceDays, now } = selling;
  const state = await options.database.withTenant(tenantId, async (tx) => {
    const sub = checkActiveUpgradeSubscription(await readSubscriptionState(tx, { graceDays, now }), {
      requireAnnual: input.expectedKind === "upgrade_annual",
    });
    if ("status" in sub) return sub;
    const extra = await input.readExtra(tx, sub, now);
    if (extra !== null && typeof extra === "object" && "status" in extra) return extra;
    const wallet = await readWallet(tx, now);
    return { sub, keptCredits: wallet.available, extra };
  });
  if ("status" in state) return state;
  const offer = resolveUpgradeOffer(catalog, state.sub, input.choice, input.expectedKind);
  if ("status" in offer) return offer;
  return { ...state, offer, now, dodo, graceDays };
}

export type UpgradeStartHandlers<TResult> = {
  expectedKind: "upgrade_monthly" | "upgrade_annual";
  prorationBillingMode: DodoProrationBillingMode;
  onAlreadyPaid: (input: { order: UpgradeOrderRow; graceDays: number }) => Promise<TResult>;
  onSucceeded: (input: {
    dodo: DodoSettings;
    sub: ActiveUpgradeSubscription;
    order: UpgradeOrderRow;
    payment: DodoPayment;
  }) => Promise<TResult>;
};

async function handleUpgradeOutcome<TResult>(
  options: PlanChangeOptions,
  tenantId: TenantId,
  ctx: {
    dodo: DodoSettings;
    sub: ActiveUpgradeSubscription;
    order: UpgradeOrderRow;
    knownPaymentIds: Set<string>;
  },
  input: { outcome: DodoChangePlanOutcome; onSucceeded: UpgradeStartHandlers<TResult>["onSucceeded"] },
): Promise<
  TResult | { status: "action_required"; url: string } | { status: "refused"; reason: PlanChangeRefusal }
> {
  const { dodo, sub, order, knownPaymentIds } = ctx;
  const { outcome, onSucceeded } = input;
  if (outcome.kind === "payment_failed") {
    await deleteDodoScheduledChange(
      dodo,
      sub.dodoSubscriptionId,
      `cancel-upgrade-${order.id}`,
      AbortSignal.timeout(dodo.deadlineMs),
    );
    await recordFailedUpgrade(options.database, tenantId, order.id, options.now());
    return refusePlanChange("payment_failed");
  }
  if (outcome.kind === "action_required") {
    await recordActionRequiredUpgrade(options.database, tenantId, order.id, { ...outcome, now: options.now() });
    return { status: "action_required", url: outcome.url };
  }
  const payment = await resolveUpgradePayment(
    dodo,
    { dodoSubscriptionId: sub.dodoSubscriptionId, paymentIdFromResponse: outcome.paymentId, knownPaymentIds },
    AbortSignal.timeout(dodo.deadlineMs),
  );
  return onSucceeded({ dodo, sub, order, payment });
}

/** Orchestrates preparing, calling Dodo, handling failures/3DS, and settling an upgrade. */
export async function executeUpgradeStart<TResult>(
  options: PlanChangeOptions,
  tenantId: TenantId,
  choice: MonthlyUpgradeChoice,
  handlers: UpgradeStartHandlers<TResult>,
): Promise<
  TResult | { status: "action_required"; url: string } | { status: "refused"; reason: PlanChangeRefusal }
> {
  parseRequestKey(choice.requestKey);
  const selling = await loadSellingUpgradeContext(options);
  if ("status" in selling) return selling;
  const { catalog, dodo, graceDays, now } = selling;
  const prepared = await options.database.withTenant(tenantId, (tx) =>
    prepareUpgradeOrder(tx, { choice, catalog, graceDays, now, expectedKind: handlers.expectedKind }),
  );
  if (prepared.status === "refused" || prepared.status === "action_required") return prepared;
  if (prepared.status === "already_paid") return handlers.onAlreadyPaid({ order: prepared.order, graceDays });
  const outcome = await callDodoChangePlan(
    dodo,
    {
      subscriptionId: prepared.sub.dodoSubscriptionId,
      productId: prepared.order.dodo_product_id,
      idempotencyKey: prepared.order.dodo_request_key,
      prorationBillingMode: handlers.prorationBillingMode,
    },
    AbortSignal.timeout(dodo.deadlineMs),
  );
  return handleUpgradeOutcome(
    options,
    tenantId,
    { ...prepared, dodo },
    { outcome, onSucceeded: handlers.onSucceeded },
  );
}
