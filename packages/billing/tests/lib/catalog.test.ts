import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../../tests/fakes/dodo.ts";
import { checkCatalog } from "../../index.ts";

test("compares a yearly product with the full published price and rejects uncertain charges", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  const price = { intervalMonths: 12, dodoProductId: "pdt_year", usdCents: 2500, taxIncluded: false };
  const plan = { key: "custom", label: "Custom", prices: [price] };
  const active = { plans: [], packs: [] };
  const candidate = { plans: [plan], packs: [] };
  const annual = {
    type: "recurring_price",
    price: 2500,
    currency: "USD",
    tax_inclusive: false,
    payment_frequency_interval: "Year",
    payment_frequency_count: 1,
  };
  fake.products.set("pdt_year", annual);
  expect(await checkCatalog(active, candidate, fake.options)).toBeUndefined();
  expect(await checkCatalog(active, candidate)).toBe("Custom");
  const previous = { ...plan, prices: [{ ...price, usdCents: 2400 }] };
  expect(await checkCatalog({ ...active, plans: [previous] }, candidate, fake.options)).toBe("Custom");
  const monthly = { ...plan, prices: [{ ...price, intervalMonths: 1 }] };
  expect(await checkCatalog({ ...active, plans: [monthly] }, candidate, fake.options)).toBe("Custom");
  fake.overrides.set("pdt_year", { pricing_mode: "by_country" });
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
  ]) {
    fake.products.set("pdt_year", { ...annual, ...difference });
    expect(await checkCatalog(active, candidate, fake.options), JSON.stringify(difference)).toBe("Custom");
  }
});
