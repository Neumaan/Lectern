import { billingCatalogFor, defaultProductSettings } from "@acme/config";
import { expect, test } from "vitest";
import {
  buildPricingPageModel,
  formatUsdCents,
  PACK_PAID_ACCESS_NOTE,
  pricingActionHref,
  SHARED_PLAN_FEATURES,
} from "./pricing-page.ts";

const workspaceUrl = "https://app.lectern.example";

const FORBIDDEN_INTERNAL_KEYS = new Set([
  "dodoProductId",
  "providerCostMicrosPerCredit",
  "minimumChargeCredits",
  "estimateMarginPercent",
  "unknownCostHoldHours",
  "slideRange",
  "graceDays",
  "lowCreditPercent",
  "packReminderDays",
  "dailyRunUtc",
  "keptActions",
  "notices",
]);

function collectKeys(value: unknown, found: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, found);
    return found;
  }
  if (value !== null && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      found.add(key);
      collectKeys(entry, found);
    }
  }
  return found;
}

function samplePlans() {
  return [
    {
      key: "pro",
      label: "Pro",
      visible: true,
      order: 3,
      monthlyCredits: 1800,
      prices: [
        { intervalMonths: 1 as const, usdCents: 6000, taxIncluded: false, dodoProductId: "pdt_pro_m" },
        { intervalMonths: 12 as const, usdCents: 57600, taxIncluded: true, dodoProductId: "pdt_pro_y" },
      ],
    },
    {
      key: "hidden",
      label: "Internal",
      visible: false,
      order: 0,
      monthlyCredits: 100,
      prices: [{ intervalMonths: 1 as const, usdCents: 900, taxIncluded: false, dodoProductId: "pdt_hidden" }],
    },
    {
      key: "starter",
      label: "Starter",
      visible: true,
      order: 1,
      monthlyCredits: 300,
      prices: [
        { intervalMonths: 1 as const, usdCents: 1500, taxIncluded: false, dodoProductId: "pdt_starter_m" },
        { intervalMonths: 12 as const, usdCents: 14900, taxIncluded: false, dodoProductId: "pdt_starter_y" },
      ],
    },
  ];
}

function samplePacks() {
  return [
    {
      key: "large",
      label: "Large pack",
      visible: true,
      order: 2,
      credits: 1500,
      validDays: 365,
      usdCents: 8000,
      taxIncluded: true,
      dodoProductId: "pdt_pack_l",
    },
    {
      key: "secret-pack",
      label: "Hidden pack",
      visible: false,
      order: 0,
      credits: 50,
      validDays: 30,
      usdCents: 100,
      taxIncluded: false,
      dodoProductId: "pdt_pack_secret",
    },
    {
      key: "small",
      label: "Small pack",
      visible: true,
      order: 1,
      credits: 100,
      validDays: 365,
      usdCents: 600,
      taxIncluded: false,
      dodoProductId: "pdt_pack_s",
    },
  ];
}

function buildSampleModel() {
  const baseCatalog = billingCatalogFor(defaultProductSettings);
  return buildPricingPageModel({
    settings: {
      ...defaultProductSettings,
      marketing: {
        recommendedPlan: "pro",
        defaultBillingInterval: "annual",
        countries: ["US", "GB"],
      },
    },
    plansCatalog: { ...baseCatalog, plans: samplePlans(), packs: samplePacks() },
    workspaceUrl,
  });
}

test("formats USD integer cents cleanly without floating-point drift", () => {
  expect(formatUsdCents(0)).toBe("$0.00");
  expect(formatUsdCents(50)).toBe("$0.50");
  expect(formatUsdCents(1500)).toBe("$15.00");
  expect(formatUsdCents(14400)).toBe("$144.00");
  expect(formatUsdCents(120000)).toBe("$1,200.00");
  expect(formatUsdCents(-3600)).toBe("-$36.00");
  expect(() => formatUsdCents(12.5)).toThrow(RangeError);
});

test("builds visible plans sorted by order with exact starter annual math", () => {
  const model = buildSampleModel();
  expect(model.defaultInterval).toBe("annual");
  expect(model.actionHref).toBe("https://app.lectern.example/onboarding/choose");
  expect(pricingActionHref(workspaceUrl)).toBe("https://app.lectern.example/onboarding/choose");
  expect(model.plans[0]?.actionHref).toBe(
    "https://app.lectern.example/onboarding/choose?plan=starter&interval=monthly",
  );
  expect(model.plans.map((plan) => plan.key)).toEqual(["starter", "pro"]);

  expect(model.plans[0]).toMatchObject({
    recommended: false,
    monthly: { priceFormatted: "$15.00", taxLabel: "Tax excluded" },
    annual: { priceFormatted: "$149.00" },
    annualSavings: {
      monthlyEquivalentCents: 1242,
      monthlyEquivalentFormatted: "$12.42",
      savingsCents: 3100,
      savingsFormatted: "$31.00",
      savingsPercent: 17,
    },
  });
});

test("marks the recommended plan and preserves annual tax-included wording", () => {
  const model = buildSampleModel();
  expect(model.plans[1]).toMatchObject({
    recommended: true,
    annual: { taxLabel: "Tax included" },
    annualSavings: {
      monthlyEquivalentCents: 4800,
      monthlyEquivalentFormatted: "$48.00",
      savingsCents: 14400,
      savingsFormatted: "$144.00",
      savingsPercent: 20,
    },
  });
});

test("builds visible credit packs without leaking internal catalog fields", () => {
  const model = buildSampleModel();
  expect(model.sharedFeatures).toEqual(SHARED_PLAN_FEATURES);
  expect(model.creditPacks.map((pack) => pack.key)).toEqual(["small", "large"]);
  expect(model.creditPacks[0]).toMatchObject({
    credits: 100,
    priceFormatted: "$6.00",
    validDays: 365,
    taxLabel: "Tax excluded",
    paidAccessNote: PACK_PAID_ACCESS_NOTE,
  });
  expect(model.creditPacks[1]).toMatchObject({
    credits: 1500,
    priceFormatted: "$80.00",
    taxLabel: "Tax included",
    paidAccessNote: PACK_PAID_ACCESS_NOTE,
  });
  expect(model.buyerCountries).toEqual(["US", "GB"]);
  expect(model.showCountryRestrictions).toBe(true);

  const keys = collectKeys(model);
  for (const forbidden of FORBIDDEN_INTERNAL_KEYS) {
    expect(keys.has(forbidden)).toBe(false);
  }
  expect(JSON.stringify(model)).not.toContain("pdt_");
});

test("clears recommended flag when the recommended plan is hidden and hides empty country restrictions", () => {
  const baseCatalog = billingCatalogFor(defaultProductSettings);
  const plansCatalog = {
    ...baseCatalog,
    plans: baseCatalog.plans.map((plan) => (plan.key === "plus" ? { ...plan, visible: false } : plan)),
  };

  const model = buildPricingPageModel({
    settings: {
      ...defaultProductSettings,
      marketing: { recommendedPlan: "plus", countries: [] },
    },
    plansCatalog,
    workspaceUrl,
  });

  expect(model.defaultInterval).toBe("monthly");
  expect(model.plans.every((plan) => !plan.recommended)).toBe(true);
  expect(model.buyerCountries).toEqual([]);
  expect(model.showCountryRestrictions).toBe(false);
  expect(collectKeys(model).has("slideRange")).toBe(false);
});

test("surfaces newSalesAllowed: false when new sales are paused", () => {
  const baseCatalog = billingCatalogFor(defaultProductSettings);
  const model = buildPricingPageModel({
    settings: defaultProductSettings,
    plansCatalog: { ...baseCatalog, newSalesAllowed: false },
    workspaceUrl,
  });

  expect(model.newSalesAllowed).toBe(false);
});
