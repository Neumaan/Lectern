import { z } from "zod";
import { requestDodo, type DodoSettings } from "./dodo-client.ts";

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

type Entry = ReturnType<typeof prices>[number];
type LinkedEntry = Entry & { dodoProductId: string };

function isLinked(item: Entry): item is LinkedEntry {
  return item.dodoProductId !== undefined;
}

const monthsPerUnit = { Day: 0, Week: 0, Month: 1, Year: 12 };
const unit = z.enum(["Day", "Week", "Month", "Year"]);
const charge = {
  price: z.int(),
  currency: z.string(),
  tax_inclusive: z.boolean().nullish(),
  discount: z.number().nullish(),
  discount_bps: z.int().nullish(),
  purchasing_power_parity: z.boolean().nullish(),
};
const oneTimePrice = z.object({
  type: z.literal("one_time_price"),
  ...charge,
  pay_what_you_want: z.boolean().nullish(),
});
const recurringPrice = z.object({
  type: z.literal("recurring_price"),
  ...charge,
  trial_period_days: z.int().nullish(),
  payment_frequency_interval: unit,
  payment_frequency_count: z.int(),
  subscription_period_interval: unit,
  subscription_period_count: z.int(),
});
// Source: https://docs.dodopayments.com/api-reference/products/get-products-1.md
const productSchema = z.object({
  product_id: z.string(),
  is_recurring: z.boolean(),
  pricing_mode: z.string().nullish(),
  price: z.discriminatedUnion("type", [
    oneTimePrice,
    recurringPrice,
    z.object({ type: z.literal("usage_based_price") }),
  ]),
});

type Product = z.infer<typeof productSchema>;
type FixedPrice = z.infer<typeof oneTimePrice> | z.infer<typeof recurringPrice>;

/** The customer pays exactly the listed amount: no discount and no price by country or currency. */
function chargesListedPrice(item: Entry, price: FixedPrice) {
  const varies = [price.discount, price.discount_bps, price.purchasing_power_parity].some(Boolean);
  const sameAmount = price.price === item.usdCents && price.currency === "USD";
  return !varies && sameAmount && price.tax_inclusive === item.taxIncluded;
}

/** A plan renews at its own interval from the first day. A pack is paid once at a fixed amount. */
function billsOnSchedule(item: Entry, recurring: boolean, price: FixedPrice) {
  if (price.type === "one_time_price") {
    return item.intervalMonths === undefined && !recurring && !price.pay_what_you_want;
  }
  const cycle = price.payment_frequency_count * monthsPerUnit[price.payment_frequency_interval];
  // Dodo ends the subscription with this period, so one no longer than a cycle would never renew.
  const period = price.subscription_period_count * monthsPerUnit[price.subscription_period_interval];
  return recurring && !price.trial_period_days && cycle === item.intervalMonths && period > cycle;
}

function matchesProduct(item: LinkedEntry, product: Product) {
  const { price } = product;
  if (price.type === "usage_based_price" || product.pricing_mode) return false;
  if (product.product_id !== item.dodoProductId) return false;
  return chargesListedPrice(item, price) && billsOnSchedule(item, product.is_recurring, price);
}

async function confirmedByDodo(item: LinkedEntry, dodo: DodoSettings) {
  const id = item.dodoProductId;
  if (!/^[\w-]+$/u.test(id)) return false;
  const read = await requestDodo(dodo, { path: `/products/${id}`, schema: productSchema });
  return read.isOk() && matchesProduct(item, read.value);
}

function sameTerms(a: Entry, b: Entry) {
  return (
    a.key === b.key &&
    a.intervalMonths === b.intervalMonths &&
    a.usdCents === b.usdCents &&
    a.taxIncluded === b.taxIncluded
  );
}

function sharesProduct(a: Entry, b: Entry) {
  return a.dodoProductId === b.dodoProductId;
}

/** Checks only changed offers. A product keeps its terms even if removed and later restored. */
export async function checkCatalog(
  active: Catalog,
  next: Catalog,
  settings?: DodoSettings,
  history?: () => Promise<Catalog[]>,
) {
  const current = prices(active);
  const candidate = prices(next);
  const changed = candidate
    .filter(isLinked)
    .filter((item) => !current.some((p) => sharesProduct(p, item) && sameTerms(p, item)));
  if (changed.length === 0) return undefined;
  const previous = [...current, ...candidate, ...((await history?.()) ?? []).flatMap(prices)];
  for (const item of changed) {
    if (previous.some((p) => sharesProduct(p, item) && !sameTerms(p, item))) return item.label;
    if (!settings || !(await confirmedByDodo(item, settings))) return item.label;
  }
  return undefined;
}
