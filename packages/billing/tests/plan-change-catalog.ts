import type { PlanCatalog } from "../index.ts";

type PlanPriceOverride = {
  usdCents?: number;
  taxIncluded?: boolean;
  productId?: string;
};

export type CatalogOverrides = {
  version?: number;
  newSalesAllowed?: boolean;
  plusMonthly?: PlanPriceOverride;
  plusAnnual?: PlanPriceOverride;
  plusCredits?: number;
  plusVisible?: boolean;
  starterMonthly?: PlanPriceOverride;
  starterCredits?: number;
  hiddenMonthly?: PlanPriceOverride;
  hiddenCredits?: number;
  includeHidden?: boolean;
  hiddenLabel?: string;
  hiddenOrder?: number;
};

function makePrice(intervalMonths: 1 | 12, usdCents: number, productId: string, override?: PlanPriceOverride) {
  return {
    intervalMonths,
    usdCents: override?.usdCents ?? usdCents,
    taxIncluded: override?.taxIncluded ?? false,
    dodoProductId: override?.productId ?? productId,
  };
}

function starterPlan(overrides: CatalogOverrides): PlanCatalog["plans"][number] {
  return {
    key: "starter",
    label: "Starter",
    visible: true,
    order: 1,
    monthlyCredits: overrides.starterCredits ?? 300,
    prices: [makePrice(1, 1500, "starter-1", overrides.starterMonthly), makePrice(12, 14400, "starter-12")],
  };
}

function plusPlan(overrides: CatalogOverrides): PlanCatalog["plans"][number] {
  return {
    key: "plus",
    label: "Plus",
    visible: overrides.plusVisible ?? true,
    order: 2,
    monthlyCredits: overrides.plusCredits ?? 750,
    prices: [
      makePrice(1, 2900, "plus-1", overrides.plusMonthly),
      makePrice(12, 28800, "plus-12", overrides.plusAnnual),
    ],
  };
}

function proPlan(): PlanCatalog["plans"][number] {
  return {
    key: "pro",
    label: "Pro",
    visible: true,
    order: 3,
    monthlyCredits: 1800,
    prices: [makePrice(1, 5900, "pro-1"), makePrice(12, 58800, "pro-12")],
  };
}

function hiddenPlan(overrides: CatalogOverrides): PlanCatalog["plans"][number] {
  return {
    key: "hidden",
    label: overrides.hiddenLabel ?? "Hidden",
    visible: false,
    order: overrides.hiddenOrder ?? 4,
    monthlyCredits: overrides.hiddenCredits ?? 100,
    prices: [makePrice(1, 900, "hidden-1", overrides.hiddenMonthly)],
  };
}

/** Builds a test catalog covering starter, plus, pro, and optional hidden legacy plans. */
export function makePlanChangeCatalog(overrides: CatalogOverrides = {}): PlanCatalog {
  const plans = [starterPlan(overrides), plusPlan(overrides), proPlan()];
  if (overrides.includeHidden !== false) plans.push(hiddenPlan(overrides));
  return {
    version: overrides.version ?? 4,
    newSalesAllowed: overrides.newSalesAllowed ?? true,
    graceDays: 7,
    keptActions: ["view", "delete", "revoke"],
    plans,
  };
}

/** Deterministic UUID-suffix sequence generator for tests. */
export function makeSequenceIds(prefix: string): () => string {
  let n = 0;
  return () => {
    n += 1;
    return `${prefix}-${String(n).padStart(12, "0")}`;
  };
}
