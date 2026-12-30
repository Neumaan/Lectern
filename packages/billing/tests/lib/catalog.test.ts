import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { checkCatalog } from "../../index.ts";

const annual = {
  type: "recurring_price",
  price: 2500,
  currency: "USD",
  tax_inclusive: false,
  payment_frequency_interval: "Year",
  payment_frequency_count: 1,
};

test("compares a yearly product with the full published price and rejects uncertain charges", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  const price = { intervalMonths: 12, dodoProductId: "pdt_year", usdCents: 2500, taxIncluded: false };
  const plan = { key: "custom", label: "Custom", prices: [price] };
  const active = { plans: [], packs: [] };
  const candidate = { plans: [plan], packs: [] };
  fake.products.set("pdt_year", annual);
  expect(await checkCatalog(active, candidate, fake.options)).toBeUndefined();
  expect(await checkCatalog(active, candidate)).toBe("Custom");
  const previous = { ...plan, prices: [{ ...price, usdCents: 2400 }] };
  expect(await checkCatalog({ ...active, plans: [previous] }, candidate, fake.options)).toBe("Custom");
  const monthly = { ...plan, prices: [{ ...price, intervalMonths: 1 }] };
  expect(await checkCatalog({ ...active, plans: [monthly] }, candidate, fake.options)).toBe("Custom");
  fake.overrides.set("pdt_year", { pricing_mode: "by_country" });
  expect(await checkCatalog(active, candidate, fake.options)).toBe("Custom");
  fake.overrides.set("pdt_year", { is_recurring: false });
  expect(await checkCatalog(active, candidate, fake.options)).toBe("Custom");
  fake.overrides.clear();
  for (const difference of [
    { price: 2501 },
    { currency: "EUR" },
    { type: "one_time_price" },
    { payment_frequency_interval: "Month" },
    { payment_frequency_count: 2 },
    { tax_inclusive: true },
    { tax_inclusive: null },
    { trial_period_days: 5 },
    { purchasing_power_parity: true },
    { discount_bps: 100 },
  ]) {
    fake.products.set("pdt_year", { ...annual, ...difference });
    expect(await checkCatalog(active, candidate, fake.options), JSON.stringify(difference)).toBe("Custom");
  }
});

const pack = {
  key: "custom",
  label: "Add credits",
  usdCents: 120,
  taxIncluded: true,
  dodoProductId: "pdt_pack",
};

test("verifies linked packs by ID and terms while skipping unchanged or malformed IDs", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  const catalog = { plans: [], packs: [pack] };
  const empty = { plans: [], packs: [] };
  const price = {
    type: "one_time_price",
    price: 120,
    currency: "USD",
    tax_inclusive: true,
    pay_what_you_want: false,
  };
  fake.products.set("pdt_pack", price);
  expect(await checkCatalog(empty, catalog, fake.options)).toBeUndefined();
  expect(await checkCatalog(catalog, catalog, fake.options)).toBeUndefined();
  expect(fake.requests).toEqual(["pdt_pack"]);
  for (const override of [
    { product_id: "another" },
    { is_recurring: true },
    { price: { ...price, type: "recurring_price" } },
    { price: { ...price, pay_what_you_want: true } },
  ]) {
    fake.overrides.set("pdt_pack", override);
    expect(await checkCatalog(empty, catalog, fake.options)).toBe("Add credits");
  }
  fake.overrides.clear();
  const old = { ...pack, dodoProductId: "previous" };
  expect(await checkCatalog({ ...catalog, packs: [old] }, catalog, fake.options)).toBeUndefined();
  const previous = { ...catalog, packs: [{ ...pack, taxIncluded: false }] };
  expect(await checkCatalog(previous, catalog, fake.options)).toBe("Add credits");
  fake.requests.length = 0;
  for (const dodoProductId of ["/wrong", "wrong/"]) {
    const packs = [{ ...pack, dodoProductId }];
    expect(await checkCatalog(empty, { ...catalog, packs }, fake.options)).toBe("Add credits");
  }
  expect(fake.requests).toEqual([]);
});
