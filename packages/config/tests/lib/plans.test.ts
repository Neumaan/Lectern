import { expect, test } from "vitest";
import * as config from "../../index.ts";

const settings = config.defaultProductSettings;

test("legacy settings use the draft USD catalog until a complete catalog replaces it", () => {
  const billing = config.billingCatalogFor(settings);
  expect(() => config.billingCatalogFor({ billing: { ...billing, minimumChargeCredits: -1 } })).toThrow();
  const partial = { ...billing, plans: billing.plans.slice(1) };
  expect(config.retainsBillingKeys({ billing }, { billing: partial })).toBe(false);
  expect(billing.plans.map((p) => [p.key, p.monthlyCredits, p.prices.map((price) => price.usdCents)])).toEqual([
    ["starter", 300, [1500, 14400]],
    ["plus", 750, [3000, 28800]],
    ["pro", 1800, [6000, 57600]],
  ]);
  expect(billing.packs.map((p) => [p.credits, p.usdCents, p.validDays])).toEqual([
    [100, 600, 365],
    [500, 2800, 365],
    [1500, 8000, 365],
  ]);
  const custom = { ...billing, plans: [], packs: [], providerCostMicrosPerCredit: 5000 };
  expect(config.billingCatalogFor({ billing: custom })).toEqual(custom);
});

const price = { intervalMonths: 1, usdCents: 100, taxIncluded: true, dodoProductId: "pdt_monthly" };
const annual = { ...price, intervalMonths: 12, usdCents: 1199, dodoProductId: "pdt_annual" };
test("accepts the price floors and checks every interval and offer", () => {
  const billing = config.billingCatalogFor(settings);
  const plan = { ...billing.plans[0], prices: [annual, price] };
  const pack = { ...billing.packs[0], usdCents: 50, dodoProductId: "pdt_pack" };
  const custom = { ...billing, plans: [plan], packs: [pack] };
  const valid = (edit: unknown) => config.productSettingsSchema.safeParse({ ...settings, billing: edit }).success;
  expect(valid(custom)).toBe(true);
  expect(valid({ ...custom, plans: [{ ...plan, prices: [{ ...price, intervalMonths: 3 }] }] })).toBe(true);
  for (const prices of [
    [price, price],
    [price, { ...annual, usdCents: 1201 }],
    [{ ...price, usdCents: 99 }],
    [{ ...price, usdCents: 100.1 }],
    [{ ...annual, usdCents: 1200 }, price],
  ]) {
    expect(valid({ ...custom, plans: [{ ...plan, prices }] })).toBe(false);
  }
  for (const edit of [
    { plans: [plan, plan] },
    { packs: [pack, pack] },
    { packs: [{ ...pack, key: plan.key }] },
    { packs: [{ ...pack, usdCents: 49 }] },
    { packs: [{ ...pack, credits: 1.5 }] },
    { plans: [{ ...plan, monthlyCredits: 0 }] },
    { packs: [{ ...pack, key: " " }] },
    { dailyRunUtc: "03:00:00" },
    { keptActions: ["edit"] },
    { lowCreditPercent: 101 },
    { estimateMarginPercent: -1 },
    { dailyRunUtc: "24:00" },
    { notices: { ...billing.notices, accessEnded: { ...billing.notices.accessEnded, subject: "{price}" } } },
  ])
    expect(valid({ ...custom, ...edit })).toBe(false);
  expect(valid({ plans: [] })).toBe(false);
});

test("public projections reveal no private catalog data", () => {
  const custom = config.billingCatalogFor(settings);
  custom.plans = custom.plans.map((plan) => ({ ...plan, prices: [price, annual] }));
  custom.packs = custom.packs.map((pack) => ({ ...pack, dodoProductId: "pdt_pack" }));
  const billing = { ...custom, estimateMarginPercent: 37, providerCostMicrosPerCredit: 4213 };
  const published = config.productSettingsSchema.parse({ ...settings, billing });
  for (const project of [
    config.projectPublicSettings,
    config.projectPublicTheme,
    config.projectPublicFeatures,
    config.projectPublicLocalization,
    config.projectPublicBranding,
  ]) {
    expect(project(published)).toEqual(project(settings));
    const output = JSON.stringify(project(published));
    expect(output).not.toMatch(/dodoProductId|providerCostMicrosPerCredit|estimateMarginPercent/u);
  }
  const publicContent = config.projectPublicContent(published);
  expect(publicContent.onboardingChoices?.plans.map((entry) => entry.key)).toEqual(["starter", "plus", "pro"]);
  expect(publicContent.onboardingChoices?.plans.flatMap((entry) => entry.prices)).toHaveLength(6);
  expect(JSON.stringify(publicContent)).not.toMatch(
    /dodoProductId|providerCostMicrosPerCredit|estimateMarginPercent/u,
  );
});
