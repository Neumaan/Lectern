import type { Database } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import { z } from "zod";
import type { CheckoutOptions } from "./checkout.ts";
import type { PlanCatalog } from "./catalog-types.ts";
import type { DodoSettings } from "./dodo-client.ts";
import type { OrderTerms } from "./orders.ts";
import type { AccountSubscriptionState } from "./subscription-state.ts";

export type PlanTerm = {
  planKey: string;
  intervalMonths: number;
  monthlyCredits: number;
};

export type PlanChangeKind = "upgrade_monthly" | "upgrade_annual" | "renewal" | "same";

export type PlanChangeRefusal =
  | "sales_closed"
  | "not_available"
  | "no_subscription"
  | "ended"
  | "in_grace"
  | "cancellation_set"
  | "not_upgrade"
  | "payment_failed";

export type UpgradePreviewChoice = {
  planKey: string;
  intervalMonths: number;
};

export type MonthlyUpgradeChoice = UpgradePreviewChoice & {
  requestKey: string;
};

export type MonthlyUpgradePreviewResult =
  | {
      status: "ok";
      chargeCents: number;
      taxCents: number;
      totalCents: number;
      currency: "USD";
      taxIncluded: boolean;
      keptCredits: number;
      addedCredits: number;
      totalCreditsAfter: number;
      newRenewalDate: string;
    }
  | { status: "refused"; reason: PlanChangeRefusal };

export type MonthlyUpgradeStartResult =
  | { status: "ok"; newRenewalDate: string; addedCredits: number; totalCreditsAfter: number }
  | { status: "action_required"; url: string }
  | { status: "refused"; reason: PlanChangeRefusal };

/** Base options shared by scheduled renewal and price-change workflows. */
/** Input for building the unique email key for a renewal price or credit change notice. */
export type PriceChangeEmailKeyInput = {
  subscriptionId: string;
  renewalDate: string;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
};

/** Payload handed to `queuePriceChangingEmail` inside the reconciling transaction. */
export type PriceChangingEmailPayload = {
  key: string;
  values: {
    subscriptionId: string;
    planKey: string;
    intervalMonths: number;
    renewalDate: string;
    oldUsdCents: number;
    oldTaxIncluded: boolean;
    oldMonthlyCredits: number;
    newUsdCents: number;
    newTaxIncluded: boolean;
    newMonthlyCredits: number;
  };
};

export type ScheduledChangeBaseOptions = {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  catalog: () => Promise<PlanCatalog>;
  selling: { dodo: DodoSettings } | undefined;
  graceDays?: number | undefined;
  newId?: (() => string) | undefined;
};

export type PlanChangeOptions = {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  catalog: () => Promise<PlanCatalog>;
  selling: Pick<CheckoutOptions, "dodo"> | undefined;
  /** Optional override for grace days; defaults to `catalog.graceDays ?? 0`. */
  graceDays?: number | undefined;
};

export type CatalogOffer = {
  planKey: string;
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  monthlyCredits: number;
  productId: string | undefined;
  settingsVersion: number;
};

export type UpgradeOffer = Omit<CatalogOffer, "productId"> & { productId: string };

export type ActiveUpgradeSubscription = {
  subscriptionId: string;
  dodoSubscriptionId: string;
  planKey: string;
  intervalMonths: number;
  monthlyCredits: number;
};

export type UpgradeOrderRow = OrderTerms;

const requestKeySchema = z.uuid();

/** Builds a refused plan-change result. */
export function refusePlanChange(reason: PlanChangeRefusal): { status: "refused"; reason: PlanChangeRefusal } {
  return { status: "refused", reason };
}

/** Validates a UUID request key used to make plan-change operations idempotent. */
export function parseRequestKey(requestKey: string): string {
  const parsed = requestKeySchema.safeParse(requestKey);
  if (!parsed.success) throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["requestKey"] });
  return parsed.data;
}

/**
 * Classifies a plan change per the Phase 7 rule:
 * an upgrade gives more monthly credits without shortening the interval,
 * or moves the same plan from monthly to annual. Everything else waits for renewal.
 */
export function classifyPlanChange(current: PlanTerm, target: PlanTerm): PlanChangeKind {
  if (current.planKey === target.planKey && current.intervalMonths === target.intervalMonths) return "same";
  if (target.intervalMonths < current.intervalMonths) return "renewal";
  const moreCredits = target.monthlyCredits > current.monthlyCredits;
  const samePlanToAnnual =
    current.planKey === target.planKey && current.intervalMonths === 1 && target.intervalMonths > 1;
  if (!moreCredits && !samePlanToAnnual) return "renewal";
  return current.intervalMonths === 1 ? "upgrade_monthly" : "upgrade_annual";
}

/** Finds a catalog offer for a plan and billing interval. */
export function findCatalogOffer(
  catalog: PlanCatalog,
  choice: { planKey: string; intervalMonths: number; requireVisible: boolean },
): CatalogOffer | undefined {
  const plan = catalog.plans.find(
    (item) => item.key === choice.planKey && (!choice.requireVisible || item.visible),
  );
  const price = plan?.prices.find((item) => item.intervalMonths === choice.intervalMonths);
  if (plan === undefined || price === undefined) return undefined;
  return {
    planKey: plan.key,
    intervalMonths: price.intervalMonths,
    usdCents: price.usdCents,
    taxIncluded: price.taxIncluded,
    monthlyCredits: plan.monthlyCredits,
    productId: price.dodoProductId,
    settingsVersion: catalog.version,
  };
}

function hasActiveSubscriptionIdentity(
  sub: AccountSubscriptionState,
): sub is AccountSubscriptionState & ActiveUpgradeSubscription {
  return (
    sub.state !== "none" &&
    sub.subscriptionId !== undefined &&
    sub.dodoSubscriptionId !== undefined &&
    sub.planKey !== undefined &&
    sub.intervalMonths !== undefined &&
    sub.monthlyCredits !== undefined
  );
}

const inactiveStateRefusals: Partial<Record<AccountSubscriptionState["state"], PlanChangeRefusal>> = {
  ended: "ended",
  grace: "in_grace",
  ending: "cancellation_set",
};

/** Verifies the account has an active subscription eligible for a plan change. */
export function checkActiveUpgradeSubscription(
  sub: AccountSubscriptionState,
  options?: { requireAnnual?: boolean },
): ActiveUpgradeSubscription | { status: "refused"; reason: PlanChangeRefusal } {
  if (!hasActiveSubscriptionIdentity(sub)) return refusePlanChange("no_subscription");
  const refusedState = sub.endedAt !== null ? "ended" : inactiveStateRefusals[sub.state];
  if (refusedState !== undefined) return refusePlanChange(refusedState);
  if (options?.requireAnnual === true && sub.intervalMonths <= 1) return refusePlanChange("not_upgrade");
  return {
    subscriptionId: sub.subscriptionId,
    dodoSubscriptionId: sub.dodoSubscriptionId,
    planKey: sub.planKey,
    intervalMonths: sub.intervalMonths,
    monthlyCredits: sub.monthlyCredits,
  };
}

/** Resolves a visible catalog offer for an upgrade of the requested kind. */
export function resolveUpgradeOffer(
  catalog: PlanCatalog,
  current: PlanTerm,
  choice: UpgradePreviewChoice,
  expectedKind: "upgrade_monthly" | "upgrade_annual",
): UpgradeOffer | { status: "refused"; reason: PlanChangeRefusal } {
  const offer = findCatalogOffer(catalog, {
    planKey: choice.planKey,
    intervalMonths: choice.intervalMonths,
    requireVisible: true,
  });
  if (offer?.productId === undefined) return refusePlanChange("not_available");
  const classification = classifyPlanChange(current, offer);
  if (classification !== expectedKind) return refusePlanChange("not_upgrade");
  return { ...offer, productId: offer.productId };
}
