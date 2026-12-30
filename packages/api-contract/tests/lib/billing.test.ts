import { expect, test } from "vitest";
import { billingContract } from "../../index.ts";

const { inputSchema, outputSchema } = billingContract.overview["~orpc"];
const price = { intervalMonths: 1, usdCents: 1500, taxIncluded: false };
const plan = { key: "starter", label: "Starter", monthlyCredits: 300, prices: [price] };

test("the overview carries plans and refuses a product ID, provider cost or margin at any level", () => {
  const accepts = (value: unknown) => outputSchema?.safeParse(value).success;
  expect(accepts({ plans: [plan] })).toBe(true);
  expect([
    accepts({ plans: [{ ...plan, prices: [{ ...price, dodoProductId: "pdt_1" }] }] }),
    accepts({ plans: [{ ...plan, providerCostMicrosPerCredit: 1 }] }),
    accepts({ plans: [plan], estimateMarginPercent: 20 }),
  ]).toEqual([false, false, false]);
});

test("the overview takes no input that could name another account", () => {
  expect(inputSchema?.safeParse({}).success).toBe(true);
  expect(inputSchema?.safeParse({ tenantId: "0199f0c0-0000-7000-8000-000000000005" }).success).toBe(false);
});
