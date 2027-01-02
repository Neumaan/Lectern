import defaults from "../defaults/plans.json" with { type: "json" };
import { billingCatalogSchema, type BillingCatalog } from "./plans.ts";

type CatalogSettings = { billing?: BillingCatalog | undefined };

export function billingCatalogFor(settings: CatalogSettings = {}): BillingCatalog {
  return billingCatalogSchema.parse(settings.billing ?? defaults, { jitless: true });
}

export function retainsBillingKeys(active: CatalogSettings = {}, candidate: CatalogSettings): boolean {
  const current = billingCatalogFor(active);
  const next = billingCatalogFor(candidate);
  return (["plans", "packs"] as const).every((kind) => {
    const keys = new Set(next[kind].map((item) => item.key));
    return current[kind].every((item) => keys.has(item.key));
  });
}
