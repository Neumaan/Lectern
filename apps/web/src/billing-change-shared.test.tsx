import { defaultPublicContent } from "@acme/config";
import { expect, test, vi } from "vitest";
import {
  collectPlanOptions,
  getOrCreateRequestKey,
  getUpgradeBlocker,
  intervalLabel,
  planOptionKey,
  submitUpgradeChoice,
  usdLocalization,
} from "./billing-change-shared.tsx";
import {
  plusAnnualOption,
  plusMonthlyOption,
  testCatalogPlans,
  testLocalization,
} from "./billing-change-test-helpers.tsx";

const copy = defaultPublicContent.copy;

test("intervalLabel formats monthly, annual, and arbitrary intervals", () => {
  expect(intervalLabel(copy, 1, testLocalization)).toBe(copy.billingMonthlyLabel);
  expect(intervalLabel(copy, 12, testLocalization)).toBe(copy.billingAnnualLabel);
  expect(intervalLabel(copy, 3, testLocalization)).toBe("Every 3 months");
});

test("planOptionKey and usdLocalization return expected key and USD currency", () => {
  expect(planOptionKey(plusAnnualOption)).toBe("plus:12");
  expect(usdLocalization({ ...testLocalization, currency: "EUR" })).toEqual({
    ...testLocalization,
    currency: "USD",
  });
});

test("getUpgradeBlocker maps sales and subscription states in precedence order", () => {
  expect(getUpgradeBlocker(false, "grace")).toBe("sales_closed");
  expect(getUpgradeBlocker(true, "grace")).toBe("in_grace");
  expect(getUpgradeBlocker(true, "ending")).toBe("cancellation_set");
  expect(getUpgradeBlocker(true, "ended")).toBe("ended");
  expect(getUpgradeBlocker(true, "active")).toBeUndefined();
});

test("collectPlanOptions filters and flattens matching catalog entries", () => {
  const annualOnly = collectPlanOptions(testCatalogPlans, (_plan, price) => price.intervalMonths === 12);
  expect(annualOnly).toEqual([
    {
      planKey: "starter",
      planLabel: "Starter",
      intervalMonths: 12,
      usdCents: 14400,
      taxIncluded: false,
      monthlyCredits: 300,
      forSale: true,
    },
    plusAnnualOption,
    {
      planKey: "pro",
      planLabel: "Pro",
      intervalMonths: 12,
      usdCents: 58800,
      taxIncluded: false,
      monthlyCredits: 1800,
      forSale: true,
    },
  ]);
});

test("getOrCreateRequestKey reuses key per option and isolates distinct options", () => {
  const map = new Map<string, string>();
  const first = getOrCreateRequestKey(map, plusMonthlyOption);
  const second = getOrCreateRequestKey(map, plusMonthlyOption);
  const other = getOrCreateRequestKey(map, plusAnnualOption);
  expect(first.key).toBe("plus:1");
  expect(second.requestKey).toBe(first.requestKey);
  expect(other.key).toBe("plus:12");
  expect(other.requestKey).not.toBe(first.requestKey);
});

test("submitUpgradeChoice clears request key on ok and refused outcomes", async () => {
  const requestKeys = new Map<string, string>();
  const onCompleted = vi.fn();
  const onRefused = vi.fn();
  const okResult = { status: "ok" as const, totalCreditsAfter: 950 };
  await submitUpgradeChoice({
    requestKeys,
    option: plusMonthlyOption,
    onConfirm: () => Promise.resolve(okResult),
    onRedirect: vi.fn(),
    onActionRequired: vi.fn(),
    onRefused,
    onCompleted,
    onError: vi.fn(),
  });
  expect(onCompleted).toHaveBeenCalledWith(okResult);
  expect(requestKeys.has("plus:1")).toBe(false);

  await submitUpgradeChoice({
    requestKeys,
    option: plusMonthlyOption,
    onConfirm: () => Promise.resolve({ status: "refused", reason: "payment_failed" }),
    onRedirect: vi.fn(),
    onActionRequired: vi.fn(),
    onRefused,
    onCompleted,
    onError: vi.fn(),
  });
  expect(onRefused).toHaveBeenCalledWith("payment_failed");
  expect(requestKeys.has("plus:1")).toBe(false);
});

test("submitUpgradeChoice preserves request key on action_required and thrown error", async () => {
  const requestKeys = new Map<string, string>();
  const onActionRequired = vi.fn();
  const onRedirect = vi.fn();
  const onError = vi.fn();
  const actionUrl = "https://checkout.dodopayments.com/confirm/3ds_shared";
  await submitUpgradeChoice({
    requestKeys,
    option: plusAnnualOption,
    onConfirm: () => Promise.resolve({ status: "action_required", url: actionUrl }),
    onRedirect,
    onActionRequired,
    onRefused: vi.fn(),
    onCompleted: vi.fn(),
    onError,
  });
  const savedKey = requestKeys.get("plus:12");
  expect(onActionRequired).toHaveBeenCalledWith(actionUrl);
  expect(onRedirect).toHaveBeenCalledWith(actionUrl);
  expect(typeof savedKey).toBe("string");

  await submitUpgradeChoice({
    requestKeys,
    option: plusAnnualOption,
    onConfirm: () => Promise.reject(new Error("network down")),
    onRedirect,
    onActionRequired,
    onRefused: vi.fn(),
    onCompleted: vi.fn(),
    onError,
  });
  expect(onError).toHaveBeenCalledTimes(1);
  expect(requestKeys.get("plus:12")).toBe(savedKey);
});
