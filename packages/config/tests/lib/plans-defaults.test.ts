import { expect, test } from "vitest";
import * as config from "../../index.ts";

test("billingCatalogFor falls back to the default catalog and keeps explicit overrides", () => {
  const catalog = config.billingCatalogFor();
  expect(catalog.plans.map((plan) => plan.key)).toEqual(["starter", "plus", "pro"]);
  expect(catalog.packs.map((pack) => pack.key)).toEqual(["small", "medium", "large"]);

  const renamed = { ...catalog, lowCreditPercent: 15 };
  expect(config.billingCatalogFor({ billing: renamed }).lowCreditPercent).toBe(15);
});

test("retainsBillingKeys requires every existing plan and pack key to remain present", () => {
  const catalog = config.billingCatalogFor();
  expect(config.retainsBillingKeys({ billing: catalog }, { billing: catalog })).toBe(true);

  const withoutPack = { ...catalog, packs: catalog.packs.slice(0, -1) };
  expect(config.retainsBillingKeys({ billing: catalog }, { billing: withoutPack })).toBe(false);
});
