import { z } from "zod";
import { requestDodo, type DodoSettings } from "./dodo-client.ts";

export type BillingSettings = {
  dodo: DodoSettings;
  /** One deadline for all product reads of a settings change, and how many of them run at once. */
  catalogCheck: { deadlineMs: number; maxParallel: number };
  /** How long a customer has to pay after choosing an offer. */
  checkout: { sessionMinutes: number };
  /** One deadline for all Dodo reads of a single purchase sync. */
  purchaseSync: { deadlineMs: number };
};

/** Why a catalog change is refused: Dodo charges something else for the named offer, or gave no usable answer. */
export type CatalogRefusal = { reason: "price_mismatch"; offer: string } | { reason: "provider_unavailable" };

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

/** A price can be sold only once it is linked to the Dodo product that charges it. */
function isForSale(item: Entry): item is LinkedEntry {
  return item.dodoProductId !== undefined;
}

/** The offers staff can publish but nobody can buy yet. A plan is named once per billing interval. */
export function offersNotForSale(catalog: Catalog) {
  return prices(catalog)
    .filter((item) => !isForSale(item))
    .map(({ label, intervalMonths }) => ({ label, ...(intervalMonths !== undefined && { intervalMonths }) }));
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

function mismatch(item: Entry): CatalogRefusal {
  return { reason: "price_mismatch", offer: item.label };
}

async function compareWithDodo(
  item: LinkedEntry,
  dodo: DodoSettings,
  signal: AbortSignal,
): Promise<CatalogRefusal | undefined> {
  const id = item.dodoProductId;
  if (!/^[\w-]+$/u.test(id)) return mismatch(item);
  const read = await requestDodo(dodo, { path: `/products/${id}`, schema: productSchema, signal });
  if (read.isOk()) return matchesProduct(item, read.value) ? undefined : mismatch(item);
  // Dodo answered that it has no such product. Every other failure says nothing about the price.
  const unknownProduct = read.error.code === "UPSTREAM_ERROR" && read.error.status === 404;
  return unknownProduct ? mismatch(item) : { reason: "provider_unavailable" };
}

async function mapParallel<T, R>(items: readonly T[], maxParallel: number, run: (item: T) => Promise<R>) {
  const queue = items.entries();
  const results: R[] = [];
  const worker = async () => {
    for (const [index, item] of queue) results[index] = await run(item);
  };
  await Promise.all(Array.from({ length: Math.min(maxParallel, items.length) }, worker));
  return results;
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

/**
 * Checks only changed offers, and answers nothing when Dodo confirms every one of them.
 * A product keeps its terms even if removed and later restored.
 */
export async function checkCatalog(
  active: Catalog,
  next: Catalog,
  settings?: BillingSettings,
  history?: () => Promise<Catalog[]>,
): Promise<CatalogRefusal | undefined> {
  const current = prices(active);
  const candidate = prices(next);
  const changed = candidate
    .filter(isForSale)
    .filter((item) => !current.some((p) => sharesProduct(p, item) && sameTerms(p, item)));
  if (changed.length === 0) return undefined;
  const previous = [...current, ...candidate, ...((await history?.()) ?? []).flatMap(prices)];
  const reused = changed.find((item) => previous.some((p) => sharesProduct(p, item) && !sameTerms(p, item)));
  if (reused) return mismatch(reused);
  if (!settings) return { reason: "provider_unavailable" };
  const { dodo, catalogCheck } = settings;
  const signal = AbortSignal.timeout(catalogCheck.deadlineMs);
  const refusals = await mapParallel(changed, catalogCheck.maxParallel, (item) =>
    compareWithDodo(item, dodo, signal),
  );
  return refusals.find((refusal) => refusal?.reason === "price_mismatch") ?? refusals.find(Boolean);
}
