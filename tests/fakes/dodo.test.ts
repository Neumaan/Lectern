import { safeFetch } from "@acme/http";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { sellablePlans, startDodo } from "./dodo.ts";

const record = z.record(z.string(), z.unknown());

/** The `required` lists of Dodo's published product schema. */
const requiredFields = [
  "product_id",
  "business_id",
  "created_at",
  "updated_at",
  "is_recurring",
  "tax_category",
  "price",
  "license_key_enabled",
  "brand_id",
  "metadata",
  "credit_entitlements",
  "entitlements",
];
const requiredPriceFields = {
  "starter-12": [
    "type",
    "price",
    "currency",
    "payment_frequency_count",
    "payment_frequency_interval",
    "subscription_period_count",
    "subscription_period_interval",
  ],
  small: ["type", "price", "currency"],
};

async function readProduct(fake: Awaited<ReturnType<typeof startDodo>>, id: string, key?: string) {
  const { apiBaseUrl, apiKey, ...budget } = fake.options;
  const headers = { authorization: `Bearer ${key ?? apiKey}` };
  const url = `${apiBaseUrl}/products/${id}`;
  const { status, bytes } = (await safeFetch(url, { ...budget, headers, raw: true, observe: true })).unwrap();
  return { status, body: record.parse(JSON.parse(new TextDecoder().decode(bytes))) };
}

test("local products require the fixture credential and answer Dodo's error shape", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  expect(await readProduct(fake, "small", "another")).toEqual({
    status: 401,
    body: { code: "UNAUTHORIZED", message: "Unauthorized" },
  });
  expect(await readProduct(fake, "unknown")).toEqual({
    status: 404,
    body: { code: "NOT_FOUND", message: "Item not found" },
  });
});

test("local products carry every field Dodo's published contract requires", async () => {
  const fake = await startDodo();
  onTestFinished(fake.close);
  for (const [id, priceFields] of Object.entries(requiredPriceFields)) {
    const { status, body } = await readProduct(fake, id);
    expect(status).toBe(200);
    expect(Object.keys(body)).toEqual(expect.arrayContaining(requiredFields));
    expect(Object.keys(record.parse(body["price"]))).toEqual(expect.arrayContaining(priceFields));
  }
  expect((await readProduct(fake, "starter-12")).body["price"]).toMatchObject({
    payment_frequency_interval: "Month",
    payment_frequency_count: 12,
    subscription_period_interval: "Year",
    subscription_period_count: 20,
  });
});

test("every linked plan price has a local product, and no pack is linked", async () => {
  const dodo = await startDodo();
  onTestFinished(dodo.close);
  const { plans, packs } = sellablePlans();
  const linked = plans.flatMap((plan) => plan.prices.map((price) => price.dodoProductId));
  expect(linked).toEqual(["starter-1", "starter-12", "plus-1", "plus-12", "pro-1", "pro-12"]);
  expect(linked.filter((id) => !dodo.products.has(id))).toEqual([]);
  expect(packs.map((pack) => pack.dodoProductId)).toEqual([undefined, undefined, undefined]);
});
