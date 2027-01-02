import {
  CHOOSE_ONBOARDING_PATH,
  billingCatalogFor,
  defaultLocalization,
  marketingSettingsFor,
  projectPublicLocalization,
  type ProductSettings,
} from "@acme/config";

type BillingCatalog = ReturnType<typeof billingCatalogFor>;
type CatalogPlan = BillingCatalog["plans"][number];
type CatalogPack = BillingCatalog["packs"][number];

type BillingInterval = "monthly" | "annual";

type PricingPlanIntervalView = {
  readonly intervalMonths: 1 | 12;
  readonly usdCents: number;
  readonly priceFormatted: string;
  readonly taxIncluded: boolean;
  readonly taxLabel: "Tax included" | "Tax excluded";
};

type PricingPlanAnnualSavingsView = {
  readonly monthlyEquivalentCents: number;
  readonly monthlyEquivalentFormatted: string;
  readonly savingsCents: number;
  readonly savingsFormatted: string;
  readonly savingsPercent: number;
};

export type PricingPlanCardView = {
  readonly key: string;
  readonly label: string;
  readonly order: number;
  readonly monthlyCredits: number;
  readonly recommended: boolean;
  readonly monthly: PricingPlanIntervalView | null;
  readonly annual: PricingPlanIntervalView | null;
  readonly annualSavings: PricingPlanAnnualSavingsView | null;
  readonly actionHref: string;
};

type PricingCreditPackView = {
  readonly key: string;
  readonly label: string;
  readonly order: number;
  readonly credits: number;
  readonly usdCents: number;
  readonly priceFormatted: string;
  readonly validDays: number;
  readonly taxIncluded: boolean;
  readonly taxLabel: "Tax included" | "Tax excluded";
  readonly paidAccessNote: string;
};

export type PricingPageModel = {
  readonly defaultInterval: BillingInterval;
  readonly newSalesAllowed: boolean;
  readonly actionHref: string;
  readonly plans: readonly PricingPlanCardView[];
  readonly sharedFeatures: readonly string[];
  readonly creditPacks: readonly PricingCreditPackView[];
  readonly buyerCountries: readonly string[];
  readonly showCountryRestrictions: boolean;
};

export type BuildPricingPageInput = {
  readonly settings: ProductSettings;
  readonly plansCatalog?: BillingCatalog | undefined;
  readonly workspaceUrl: string;
  readonly locale?: string | undefined;
};

export const SHARED_PLAN_FEATURES: readonly string[] = [
  "Every plan includes the same features",
  "Monthly credit grant issued for each credit month",
  "View, delete, and revoke access retained without paid access",
];

export const PACK_PAID_ACCESS_NOTE = "Requires paid access to use purchased credits.";

function taxLabelFor(taxIncluded: boolean): "Tax included" | "Tax excluded" {
  return taxIncluded ? "Tax included" : "Tax excluded";
}

export function formatUsdCents(cents: number, locale: string = defaultLocalization.locale): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError("USD cent amount must be a safe integer.");
  }
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  const formattedDollars = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(dollars);
  return `${sign}$${formattedDollars}.${String(remainder).padStart(2, "0")}`;
}

/** Carries only plan and interval keys to the workspace for validation. */
export function pricingActionHref(
  workspaceUrl: string,
  plan?: string,
  interval: BillingInterval = "monthly",
): string {
  const url = new URL(CHOOSE_ONBOARDING_PATH, workspaceUrl);
  if (plan) {
    url.searchParams.set("plan", plan);
    url.searchParams.set("interval", interval);
  }
  return url.href;
}

function toIntervalView(
  price: CatalogPlan["prices"][number] | undefined,
  intervalMonths: 1 | 12,
  locale: string,
): PricingPlanIntervalView | null {
  if (!price) return null;
  return {
    intervalMonths,
    usdCents: price.usdCents,
    priceFormatted: formatUsdCents(price.usdCents, locale),
    taxIncluded: price.taxIncluded,
    taxLabel: taxLabelFor(price.taxIncluded),
  };
}

function toAnnualSavings(
  monthly: PricingPlanIntervalView | null,
  annual: PricingPlanIntervalView | null,
  locale: string,
): PricingPlanAnnualSavingsView | null {
  if (!annual) return null;
  const monthlyEquivalentCents = Math.round(annual.usdCents / 12);
  if (!monthly) {
    return {
      monthlyEquivalentCents,
      monthlyEquivalentFormatted: formatUsdCents(monthlyEquivalentCents, locale),
      savingsCents: 0,
      savingsFormatted: formatUsdCents(0, locale),
      savingsPercent: 0,
    };
  }
  const fullYearAtMonthlyCents = 12 * monthly.usdCents;
  const savingsCents = fullYearAtMonthlyCents - annual.usdCents;
  const savingsPercent = Math.round((1 - annual.usdCents / fullYearAtMonthlyCents) * 100);
  return {
    monthlyEquivalentCents,
    monthlyEquivalentFormatted: formatUsdCents(monthlyEquivalentCents, locale),
    savingsCents,
    savingsFormatted: formatUsdCents(savingsCents, locale),
    savingsPercent,
  };
}

function toPlanCardView(
  plan: CatalogPlan,
  recommendedPlan: string | null,
  actionHref: string,
  locale: string,
): PricingPlanCardView {
  const monthly = toIntervalView(
    plan.prices.find((price) => price.intervalMonths === 1),
    1,
    locale,
  );
  const annual = toIntervalView(
    plan.prices.find((price) => price.intervalMonths === 12),
    12,
    locale,
  );
  return {
    key: plan.key,
    label: plan.label,
    order: plan.order,
    monthlyCredits: plan.monthlyCredits,
    recommended: recommendedPlan !== null && plan.key === recommendedPlan,
    monthly,
    annual,
    annualSavings: toAnnualSavings(monthly, annual, locale),
    actionHref,
  };
}

function toCreditPackView(pack: CatalogPack, locale: string): PricingCreditPackView {
  return {
    key: pack.key,
    label: pack.label,
    order: pack.order,
    credits: pack.credits,
    usdCents: pack.usdCents,
    priceFormatted: formatUsdCents(pack.usdCents, locale),
    validDays: pack.validDays,
    taxIncluded: pack.taxIncluded,
    taxLabel: taxLabelFor(pack.taxIncluded),
    paidAccessNote: PACK_PAID_ACCESS_NOTE,
  };
}

function visiblePlanCards(
  plans: BillingCatalog["plans"],
  recommendedPlan: string | null,
  workspaceUrl: string,
  locale: string,
): PricingPlanCardView[] {
  return plans
    .filter((plan) => plan.visible)
    .toSorted((left, right) => left.order - right.order)
    .map((plan) => {
      const interval = plan.prices.some((price) => price.intervalMonths === 1) ? "monthly" : "annual";
      return toPlanCardView(plan, recommendedPlan, pricingActionHref(workspaceUrl, plan.key, interval), locale);
    });
}

export function buildPricingPageModel({
  settings,
  plansCatalog,
  workspaceUrl,
  locale,
}: BuildPricingPageInput): PricingPageModel {
  const catalog = plansCatalog ?? billingCatalogFor(settings);
  const marketing = marketingSettingsFor(settings, catalog.plans);
  const actionHref = pricingActionHref(workspaceUrl);
  const resolvedLocale = locale ?? projectPublicLocalization(settings).locale;
  const plans = visiblePlanCards(catalog.plans, marketing.recommendedPlan, workspaceUrl, resolvedLocale);
  const creditPacks = catalog.packs
    .filter((pack) => pack.visible)
    .toSorted((left, right) => left.order - right.order)
    .map((pack) => toCreditPackView(pack, resolvedLocale));
  const buyerCountries = [...marketing.countries];

  return {
    defaultInterval: marketing.defaultBillingInterval,
    newSalesAllowed: catalog.newSalesAllowed,
    actionHref,
    plans,
    sharedFeatures: SHARED_PLAN_FEATURES,
    creditPacks,
    buyerCountries,
    showCountryRestrictions: buyerCountries.length > 0,
  };
}
