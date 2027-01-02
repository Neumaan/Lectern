import { expect, test } from "vitest";
import { packOffer, planOffer, visiblePacks, visiblePlans, type PlanCatalog } from "../../index.ts";

const catalog: PlanCatalog = {
  version: 7,
  newSalesAllowed: true,
  plans: [
    {
      key: "pro",
      label: "Pro",
      visible: true,
      order: 2,
      monthlyCredits: 900,
      prices: [{ intervalMonths: 1, usdCents: 3_000, taxIncluded: true, dodoProductId: "pdt_pro_1" }],
    },
    {
      key: "hidden",
      label: "Hidden",
      visible: false,
      order: 0,
      monthlyCredits: 100,
      prices: [{ intervalMonths: 1, usdCents: 500, taxIncluded: false, dodoProductId: "pdt_hidden" }],
    },
    {
      key: "starter",
      label: "Starter",
      visible: true,
      order: 1,
      monthlyCredits: 300,
      prices: [{ intervalMonths: 1, usdCents: 1_500, taxIncluded: false }],
    },
  ],
  packs: [
    {
      key: "large",
      label: "Large",
      visible: true,
      order: 2,
      credits: 1_000,
      usdCents: 4_000,
      taxIncluded: true,
      validDays: 90,
      dodoProductId: "pdt_large",
    },
    {
      key: "secret",
      label: "Secret",
      visible: false,
      order: 0,
      credits: 200,
      usdCents: 900,
      taxIncluded: false,
      validDays: 30,
      dodoProductId: "pdt_secret",
    },
    {
      key: "small",
      label: "Small",
      visible: true,
      order: 1,
      credits: 250,
      usdCents: 1_000,
      taxIncluded: false,
      validDays: 60,
    },
  ],
};

test("planOffer and packOffer return offers only for visible items with a product ID", () => {
  expect(planOffer(catalog, { planKey: "pro", intervalMonths: 1 })).toEqual({
    kind: "plan",
    key: "pro",
    intervalMonths: 1,
    usdCents: 3_000,
    taxIncluded: true,
    credits: 900,
    productId: "pdt_pro_1",
    settingsVersion: 7,
  });
  expect(planOffer(catalog, { planKey: "hidden", intervalMonths: 1 })).toBeUndefined();
  expect(planOffer(catalog, { planKey: "starter", intervalMonths: 1 })).toBeUndefined();
  expect(planOffer(catalog, { planKey: "pro", intervalMonths: 12 })).toBeUndefined();

  expect(packOffer(catalog, "large")).toEqual({
    kind: "pack",
    key: "large",
    validDays: 90,
    usdCents: 4_000,
    taxIncluded: true,
    credits: 1_000,
    productId: "pdt_large",
    settingsVersion: 7,
  });
  expect(packOffer(catalog, "secret")).toBeUndefined();
  expect(packOffer(catalog, "small")).toBeUndefined();
  expect(packOffer({ ...catalog, packs: undefined }, "large")).toBeUndefined();
});

test("visiblePlans and visiblePacks sort by order, filter hidden items, and omit product IDs", () => {
  const plans = visiblePlans(catalog);
  expect(plans).toEqual([
    {
      key: "starter",
      label: "Starter",
      monthlyCredits: 300,
      prices: [{ intervalMonths: 1, usdCents: 1_500, taxIncluded: false, forSale: false }],
    },
    {
      key: "pro",
      label: "Pro",
      monthlyCredits: 900,
      prices: [{ intervalMonths: 1, usdCents: 3_000, taxIncluded: true, forSale: true }],
    },
  ]);
  expect(visiblePacks(catalog)).toEqual([
    {
      key: "small",
      label: "Small",
      credits: 250,
      usdCents: 1_000,
      taxIncluded: false,
      validDays: 60,
      forSale: false,
    },
    {
      key: "large",
      label: "Large",
      credits: 1_000,
      usdCents: 4_000,
      taxIncluded: true,
      validDays: 90,
      forSale: true,
    },
  ]);
  expect(visiblePacks({ ...catalog, packs: undefined })).toEqual([]);
});
