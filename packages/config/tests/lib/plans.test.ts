import { expect, test } from "vitest";
import {
  billingCatalogFor,
  defaultProductSettings,
  productSettingsSchema,
  projectPublicBranding,
  projectPublicContent,
  projectPublicFeatures,
  projectPublicLocalization,
  projectPublicSettings,
  projectPublicTheme,
} from "../../index.ts";

const settings = defaultProductSettings;
const billing = billingCatalogFor(settings);

test("legacy settings use the draft USD catalog until a complete catalog replaces it", () => {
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
  expect(billingCatalogFor(productSettingsSchema.parse({ ...settings, billing: custom }))).toEqual(custom);
});

const price = { intervalMonths: 1, usdCents: 100, taxIncluded: true, dodoProductId: "pdt_monthly" };
const annual = { ...price, intervalMonths: 12, usdCents: 1199, dodoProductId: "pdt_annual" };
const plan = { ...billing.plans[0], prices: [annual, price] };
const pack = { ...billing.packs[0], usdCents: 50, dodoProductId: "pdt_pack" };
const custom = { ...billing, plans: [plan], packs: [pack] };
const valid = (edit: unknown) => productSettingsSchema.safeParse({ ...settings, billing: edit }).success;

test("accepts the price floors and checks every interval and offer", () => {
  expect(valid(custom)).toBe(true);
  expect(valid({ ...custom, plans: [{ ...plan, prices: [{ ...price, intervalMonths: 3 }] }] })).toBe(true);
  for (const prices of [
    [price, price],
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
  const published = productSettingsSchema.parse({
    ...settings,
    billing: { ...custom, estimateMarginPercent: 37, providerCostMicrosPerCredit: 4213 },
  });
  for (const project of [
    projectPublicSettings,
    projectPublicTheme,
    projectPublicContent,
    projectPublicFeatures,
    projectPublicLocalization,
    projectPublicBranding,
  ]) {
    expect(project(published)).toEqual(project(settings));
  }
});
