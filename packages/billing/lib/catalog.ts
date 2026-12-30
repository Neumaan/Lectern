import { z } from "zod";
import { safeFetch, type HttpBudget } from "@acme/http";

export type DodoSettings = HttpBudget & { apiBaseUrl: string; apiKey: string };

type Price = { usdCents: number; taxIncluded: boolean; dodoProductId?: string | undefined };
type Offer = { key: string; label: string };
type Catalog = {
  plans: (Offer & { prices: (Price & { intervalMonths: number })[] })[];
  packs: (Offer & Price)[];
};

function prices(catalog: Catalog) {
  const plans = catalog.plans.flatMap(({ key, label, prices }) =>
    prices.map((price) => ({ key, label, ...price })),
  );
  return [...plans, ...catalog.packs.map((pack) => ({ ...pack, intervalMonths: undefined }))];
}

const product = z.object({
  product_id: z.string(),
  pricing_mode: z.null().optional(),
  is_recurring: z.boolean(),
  price: z.object({
    type: z.enum(["one_time_price", "recurring_price"]),
    currency: z.literal("USD"),
    price: z.int(),
    tax_inclusive: z.boolean(),
    trial_period_days: z.literal(0).optional(),
    payment_frequency_interval: z.enum(["Month", "Year"]).optional(),
    payment_frequency_count: z.int().positive().optional(),
    discount: z.literal(0).optional(),
    discount_bps: z.literal(0).nullish(),
    pay_what_you_want: z.literal(false).optional(),
    purchasing_power_parity: z.literal(false).optional(),
  }),
});

type Entry = ReturnType<typeof prices>[number];

async function matches(item: Entry, id: string, settings: DodoSettings) {
  if (!/^[\w-]+$/u.test(id)) return false;
  const { apiBaseUrl, apiKey, ...budget } = settings;
  const response = await safeFetch(`${apiBaseUrl}/products/${encodeURIComponent(id)}`, {
    ...budget,
    method: "GET",
    schema: product,
    headers: { authorization: `Bearer ${apiKey}` },
  });
  if (response.isErr()) return false;
  const { product_id, is_recurring, price } = response.value;
  if (product_id !== id || price.price !== item.usdCents || price.tax_inclusive !== item.taxIncluded) return false;
  return matchesInterval(item, is_recurring, price);
}

function matchesInterval(item: Entry, recurring: boolean, price: z.infer<typeof product>["price"]) {
  if (item.intervalMonths === undefined) return !recurring && price.type === "one_time_price";
  const { payment_frequency_interval: unit, payment_frequency_count: count } = price;
  if (!recurring || price.type !== "recurring_price" || !unit || !count) return false;
  return count * (unit === "Year" ? 12 : 1) === item.intervalMonths;
}

function sameTerms(a: Entry, b: Entry) {
  return (
    a.key === b.key &&
    a.intervalMonths === b.intervalMonths &&
    a.usdCents === b.usdCents &&
    a.taxIncluded === b.taxIncluded
  );
}

function reused(previous: Entry[], item: Entry) {
  return previous.some((p) => p.dodoProductId === item.dodoProductId && !sameTerms(p, item));
}

/** Check only changed offers. A product keeps its terms even if removed and later restored. */
export async function checkCatalog(
  active: Catalog,
  next: Catalog,
  settings?: DodoSettings,
  history?: () => Promise<Catalog[]>,
) {
  const current = prices(active);
  const candidate = prices(next);
  let previous: Entry[] | undefined;
  for (const item of candidate) {
    if (!item.dodoProductId) continue;
    const id = item.dodoProductId;
    if (current.some((p) => p.dodoProductId === id && sameTerms(p, item))) continue;
    if (!settings || !(await matches(item, id, settings))) return item.label;
    previous ??= [...current, ...candidate, ...((await history?.()) ?? []).flatMap(prices)];
    if (reused(previous, item)) return item.label;
  }
  return undefined;
}
