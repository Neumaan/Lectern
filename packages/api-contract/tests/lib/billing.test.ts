import { expect, test } from "vitest";
import { billingContract } from "../../index.ts";

const { inputSchema, outputSchema } = billingContract.overview["~orpc"];
const price = { intervalMonths: 1, usdCents: 1500, taxIncluded: false, forSale: true };
const plan = { key: "starter", label: "Starter", monthlyCredits: 300, prices: [price] };

test("the overview carries plans and refuses a product ID, provider cost or margin at any level", () => {
  const accepts = (value: unknown) => outputSchema?.safeParse(value).success;
  expect(accepts({ salesOpen: true, plans: [plan], packs: [] })).toBe(true);
  expect([
    accepts({ salesOpen: true, plans: [{ ...plan, prices: [{ ...price, dodoProductId: "pdt_1" }] }], packs: [] }),
    accepts({ salesOpen: true, plans: [{ ...plan, providerCostMicrosPerCredit: 1 }], packs: [] }),
    accepts({ salesOpen: true, plans: [plan], packs: [], estimateMarginPercent: 20 }),
  ]).toEqual([false, false, false]);
});

test("the overview takes no input that could name another account", () => {
  expect(inputSchema?.safeParse({}).success).toBe(true);
  expect(inputSchema?.safeParse({ tenantId: "0199f0c0-0000-7000-8000-000000000005" }).success).toBe(false);
});

test("a plan checkout names one offer and never an account, an address or a price", () => {
  const { inputSchema: input } = billingContract.checkout.plan["~orpc"];
  const choice = { requestKey: "0199f0c0-0000-4000-8000-000000000001", planKey: "starter", intervalMonths: 1 };
  const accepts = (value: unknown) => input?.safeParse(value).success;
  expect(accepts(choice)).toBe(true);
  for (const extra of [{ tenantId: "other" }, { address: "jane@example.com" }, { usdCents: 1 }]) {
    expect(accepts({ ...choice, ...extra })).toBe(false);
  }
  expect(accepts({ ...choice, requestKey: "1" })).toBe(false);
});

test("a checkout answer carries only an https address or a known refusal", () => {
  const { outputSchema: output } = billingContract.checkout.plan["~orpc"];
  const accepts = (value: unknown) => output?.safeParse(value).success;
  expect(
    accepts({
      status: "open",
      url: "https://test.checkout.dodopayments.com/session/cks_1",
      orderId: "0199f0c0-0000-4000-8000-000000000001",
    }),
  ).toBe(true);
  expect(accepts({ status: "refused", reason: "sales_closed" })).toBe(true);
  expect(accepts({ status: "open", url: "http://test.checkout.dodopayments.com/session/cks_1" })).toBe(false);
  expect(accepts({ status: "open", url: "javascript:alert(1)" })).toBe(false);
  expect(accepts({ status: "refused", reason: "other" })).toBe(false);
});
