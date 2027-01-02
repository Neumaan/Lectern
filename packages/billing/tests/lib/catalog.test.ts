import { expect, onTestFinished, test } from "vitest";
import { oneTimePrice, recurringPrice, startDodo } from "../../../../tests/fakes/dodo.ts";
import { checkCatalog, offersNotForSale } from "../../index.ts";

const empty = { plans: [], packs: [] };
const unavailable = { reason: "provider_unavailable" };
const differs = (offer: string) => ({ reason: "price_mismatch", offer });

async function openDodo() {
  const fake = await startDodo();
  onTestFinished(fake.close);
  return fake;
}

const annual = recurringPrice(2500, "Year");
const annualPrice = { intervalMonths: 12, dodoProductId: "pdt_year", usdCents: 2500, taxIncluded: false };
const plan = { key: "custom", label: "Custom", prices: [annualPrice] };

test("compares a yearly product with the full published price and rejects uncertain charges", async () => {
  const fake = await openDodo();
  const candidate = { plans: [plan], packs: [] };
  fake.products.set("pdt_year", annual);
  expect(await checkCatalog(empty, candidate, fake.billing)).toBeUndefined();
  for (const change of [{ usdCents: 2400 }, { intervalMonths: 1 }]) {
    const previous = { plans: [{ ...plan, prices: [{ ...annualPrice, ...change }] }], packs: [] };
    expect(await checkCatalog(previous, candidate, fake.billing)).toEqual(differs("Custom"));
  }
  for (const override of [{ pricing_mode: "by_country" }, { is_recurring: false }]) {
    fake.overrides.set("pdt_year", override);
    expect(await checkCatalog(empty, candidate, fake.billing)).toEqual(differs("Custom"));
  }
  fake.overrides.clear();
  for (const difference of [
    { price: 2501 },
    { currency: "EUR" },
    { type: "one_time_price" },
    { type: "usage_based_price" },
    { payment_frequency_interval: "Month" },
    { payment_frequency_count: 2 },
    { tax_inclusive: true },
    { tax_inclusive: null },
    { trial_period_days: 5 },
    { purchasing_power_parity: true },
    { discount: 1 },
    { discount_bps: 100 },
  ]) {
    fake.products.set("pdt_year", { ...annual, ...difference });
    expect(await checkCatalog(empty, candidate, fake.billing), JSON.stringify(difference)).toEqual(
      differs("Custom"),
    );
  }
});

test("refuses a subscription that Dodo ends before its first renewal", async () => {
  const fake = await openDodo();
  const candidate = { plans: [plan], packs: [] };
  fake.products.set("pdt_year", { ...annual, subscription_period_count: 1 });
  expect(await checkCatalog(empty, candidate, fake.billing)).toEqual(differs("Custom"));
  fake.products.set("pdt_year", {
    ...annual,
    subscription_period_interval: "Month",
    subscription_period_count: 24,
  });
  expect(await checkCatalog(empty, candidate, fake.billing)).toBeUndefined();
});

const pack = {
  key: "custom",
  label: "Add credits",
  usdCents: 120,
  taxIncluded: true,
  dodoProductId: "pdt_pack",
};
const packPrice = { ...oneTimePrice(120), tax_inclusive: true };

test("verifies linked packs by ID and terms while skipping unchanged or malformed IDs", async () => {
  const fake = await openDodo();
  const catalog = { plans: [], packs: [pack] };
  fake.products.set("pdt_pack", { ...packPrice, pay_what_you_want: false });
  expect(await checkCatalog(empty, catalog, fake.billing)).toBeUndefined();
  expect(await checkCatalog(catalog, catalog, fake.billing)).toBeUndefined();
  expect(fake.requests).toEqual(["pdt_pack"]);
  for (const override of [
    { product_id: "another" },
    { is_recurring: true },
    { price: { ...packPrice, ...recurringPrice(120, "Month"), tax_inclusive: true } },
    { price: { ...packPrice, pay_what_you_want: true } },
  ]) {
    fake.overrides.set("pdt_pack", override);
    expect(await checkCatalog(empty, catalog, fake.billing)).toEqual(differs("Add credits"));
  }
  fake.overrides.clear();
  const previous = { ...catalog, packs: [{ ...pack, taxIncluded: false }] };
  expect(await checkCatalog(previous, catalog, fake.billing)).toEqual(differs("Add credits"));
  fake.requests.length = 0;
  for (const dodoProductId of ["/wrong", "wrong/"]) {
    const packs = [{ ...pack, dodoProductId }];
    expect(await checkCatalog(empty, { ...catalog, packs }, fake.billing)).toEqual(differs("Add credits"));
  }
  expect(fake.requests).toEqual([]);
});

test("checks replacement products even at the same price and keeps IDs tied to their offer", async () => {
  const fake = await openDodo();
  const active = { plans: [], packs: [pack] };
  const replacement = { ...pack, dodoProductId: "new_product" };
  const next = { plans: [], packs: [replacement] };
  expect(await checkCatalog(active, next, fake.billing)).toEqual(differs("Add credits"));
  fake.products.set("new_product", packPrice);
  const other = { ...pack, key: "another", usdCents: 200, dodoProductId: "another_product" };
  const current = { plans: [], packs: [pack, other] };
  const revised = { plans: [], packs: [replacement, other] };
  expect(await checkCatalog(current, revised, fake.billing)).toBeUndefined();
  const duplicate = { ...replacement, key: "duplicate" };
  expect(await checkCatalog(next, { ...next, packs: [replacement, duplicate] }, fake.billing)).toEqual(
    differs("Add credits"),
  );
});

test("accepts a custom billing interval only when Dodo matches it", async () => {
  const fake = await openDodo();
  const price = { intervalMonths: 3, dodoProductId: "quarter", usdCents: 2500, taxIncluded: false };
  const next = { plans: [{ key: "custom", label: "Quarterly", prices: [price] }], packs: [] };
  const terms = recurringPrice(2500, "Month", 3);
  fake.products.set("quarter", { ...terms, purchasing_power_parity: false });
  expect(await checkCatalog(empty, next, fake.billing)).toBeUndefined();
  fake.products.set("quarter", { ...terms, payment_frequency_interval: "Week" });
  expect(await checkCatalog(empty, next, fake.billing)).toEqual(differs("Quarterly"));
});

test("tells an unusable answer from Dodo apart from a price that differs", async () => {
  const fake = await openDodo();
  const catalog = { plans: [], packs: [pack] };
  expect(await checkCatalog(empty, catalog)).toEqual(unavailable);
  expect(await checkCatalog(empty, catalog, fake.billing)).toEqual(differs("Add credits"));
  fake.products.set("pdt_pack", packPrice);
  for (const status of [401, 403, 429, 500, 503]) {
    fake.failures.set("pdt_pack", status);
    expect(await checkCatalog(empty, catalog, fake.billing), String(status)).toEqual(unavailable);
  }
  fake.failures.clear();
  const { subscription_period_count: _omitted, ...incomplete } = recurringPrice(120, "Month");
  fake.products.set("pdt_pack", incomplete);
  expect(await checkCatalog(empty, catalog, fake.billing)).toEqual(unavailable);
  const second = { ...pack, key: "second", label: "Second", dodoProductId: "missing" };
  fake.failures.set("pdt_pack", 503);
  expect(await checkCatalog(empty, { plans: [], packs: [pack, second] }, fake.billing)).toEqual(differs("Second"));
});

function linkedPacks(count: number) {
  const packs = Array.from({ length: count }, (_, index) => ({
    ...pack,
    key: `pack-${index}`,
    dodoProductId: `pdt_${index}`,
  }));
  return { plans: [], packs };
}

test("reads changed products side by side, so slow answers do not add up", async () => {
  const fake = await openDodo();
  const catalog = linkedPacks(3);
  for (const { dodoProductId } of catalog.packs) fake.products.set(dodoProductId, packPrice);
  fake.hold.until = 3;
  expect(await checkCatalog(empty, catalog, fake.billing)).toBeUndefined();
  expect(fake.requests.toSorted()).toEqual(["pdt_0", "pdt_1", "pdt_2"]);
});

test("stops at the total deadline without starting more reads than the configured number", async () => {
  const fake = await openDodo();
  fake.hold.until = Number.POSITIVE_INFINITY;
  const billing = {
    ...fake.billing,
    dodo: { ...fake.options, deadlineMs: 30_000 },
    catalogCheck: { deadlineMs: 1000, maxParallel: 2 },
  };
  expect(await checkCatalog(empty, linkedPacks(5), billing)).toEqual(unavailable);
  expect(fake.requests.toSorted()).toEqual(["pdt_0", "pdt_1"]);
});

test("lists each price without a product as not for sale", () => {
  const { dodoProductId: _pack, ...draftPack } = pack;
  const { dodoProductId: _price, ...draftPrice } = annualPrice;
  const prices = [{ ...annualPrice, intervalMonths: 1 }, draftPrice];
  const catalog = { plans: [{ ...plan, prices }], packs: [draftPack, { ...pack, key: "linked" }] };
  expect(offersNotForSale(catalog)).toEqual([{ label: "Custom", intervalMonths: 12 }, { label: "Add credits" }]);
});
