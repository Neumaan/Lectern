import type { PlanCatalog } from "./catalog-types.ts";
import type { Offer } from "./orders.ts";

export function planOffer(
  catalog: PlanCatalog,
  choice: { planKey: string; intervalMonths: number },
): Offer | undefined {
  const plan = catalog.plans.find((item) => item.key === choice.planKey && item.visible);
  const price = plan?.prices.find((item) => item.intervalMonths === choice.intervalMonths);
  if (plan === undefined || price?.dodoProductId === undefined) return undefined;
  return {
    kind: "plan",
    key: plan.key,
    intervalMonths: choice.intervalMonths,
    usdCents: price.usdCents,
    taxIncluded: price.taxIncluded,
    credits: plan.monthlyCredits,
    productId: price.dodoProductId,
    settingsVersion: catalog.version,
  };
}

export function packOffer(catalog: PlanCatalog, packKey: string): Offer | undefined {
  const pack = (catalog.packs ?? []).find((item) => item.key === packKey && item.visible);
  if (pack?.dodoProductId === undefined) return undefined;
  return {
    kind: "pack",
    key: pack.key,
    validDays: pack.validDays,
    usdCents: pack.usdCents,
    taxIncluded: pack.taxIncluded,
    credits: pack.credits,
    productId: pack.dodoProductId,
    settingsVersion: catalog.version,
  };
}

/** Names each field a customer may see, so product IDs, provider cost and margin stay on the server. */
export function visiblePlans({ plans }: PlanCatalog) {
  return plans
    .filter((plan) => plan.visible)
    .toSorted((a, b) => a.order - b.order)
    .map(({ key, label, monthlyCredits, prices }) => ({
      key,
      label,
      monthlyCredits,
      prices: prices.map(({ intervalMonths, usdCents, taxIncluded, dodoProductId }) => ({
        intervalMonths,
        usdCents,
        taxIncluded,
        forSale: dodoProductId !== undefined,
      })),
    }));
}

export function visiblePacks({ packs = [] }: PlanCatalog) {
  return packs
    .filter((pack) => pack.visible)
    .toSorted((a, b) => a.order - b.order)
    .map(({ key, label, credits, usdCents, taxIncluded, validDays, dodoProductId }) => ({
      key,
      label,
      credits,
      usdCents,
      taxIncluded,
      validDays,
      forSale: dodoProductId !== undefined,
    }));
}
