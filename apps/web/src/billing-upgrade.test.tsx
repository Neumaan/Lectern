// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { BillingSubscriptionState } from "./billing-change-shared.tsx";
import {
  assertUpgradeBlockers,
  plusMonthlyOption,
  renderWithUi,
  testCatalogPlans,
} from "./billing-change-test-helpers.tsx";
import {
  BillingUpgradePanel,
  monthlyUpgradeOptions,
  type UpgradePreviewResult,
  type UpgradeStartResult,
} from "./billing-upgrade.tsx";
import {
  assertPaymentFailedThenActionRequired,
  confirmAndExpectCredits,
  expectTextsPresent,
  openUpgradeReview,
  upgradePanelProps,
} from "./tests/billing-upgrade-helpers.tsx";

const plusRenewalDate = "2027-02-20T09:00:00.000Z";
const starterAndPlusPlans = testCatalogPlans.slice(0, 2);
const activeMonthlySub = { state: "active", planKey: "starter", intervalMonths: 1, monthlyCredits: 300 } as const;

type MonthlyPreviewFn = (choice: { planKey: string; intervalMonths: number }) => Promise<UpgradePreviewResult>;
type MonthlyConfirmFn = (choice: {
  requestKey: string;
  planKey: string;
  intervalMonths: number;
}) => Promise<UpgradeStartResult>;

const okMonthlyPreview: UpgradePreviewResult = {
  status: "ok",
  chargeCents: 2900,
  taxCents: 290,
  totalCents: 3190,
  currency: "USD",
  taxIncluded: false,
  keptCredits: 200,
  addedCredits: 750,
  totalCreditsAfter: 950,
  newRenewalDate: plusRenewalDate,
};

afterEach(cleanup);

test("monthlyUpgradeOptions offers higher monthly plans and same-or-higher annual plans", () => {
  const options = monthlyUpgradeOptions(
    { planKey: "starter", intervalMonths: 1, monthlyCredits: 300 },
    starterAndPlusPlans,
  );
  expect(options.map((option) => [option.planKey, option.intervalMonths])).toEqual([
    ["starter", 12],
    ["plus", 1],
    ["plus", 12],
  ]);
  expect(
    monthlyUpgradeOptions({ planKey: "starter", intervalMonths: 12, monthlyCredits: 300 }, starterAndPlusPlans),
  ).toEqual([]);
});

function makeMonthlyPanel(overrides: {
  state?: "active" | "ending" | "grace" | "ended" | undefined;
  salesOpen?: boolean | undefined;
  onPreview: MonthlyPreviewFn;
  onConfirm: MonthlyConfirmFn;
  onRedirect?: ((url: string) => void) | undefined;
}) {
  const subscription: BillingSubscriptionState = activeMonthlySub;
  const shared = upgradePanelProps({ subscription, option: plusMonthlyOption }, overrides);
  return <BillingUpgradePanel {...shared} />;
}

test("preview shows charge with tax, 200 kept + 750 added = 950 credits, renewal date, and refund rule", async () => {
  const onPreview = vi.fn<MonthlyPreviewFn>(() => Promise.resolve(okMonthlyPreview));
  const onConfirm = vi.fn<MonthlyConfirmFn>(() =>
    Promise.resolve({ status: "ok", newRenewalDate: plusRenewalDate, addedCredits: 750, totalCreditsAfter: 950 }),
  );
  renderWithUi(makeMonthlyPanel({ onPreview, onConfirm }));
  await openUpgradeReview("Upgrade to Plus (Monthly)", "Review upgrade to Plus (Monthly)");
  expect(onPreview).toHaveBeenCalledWith({ planKey: "plus", intervalMonths: 1 });
  expectTextsPresent(["$31.90", "$2.90", "200", "750", "950"]);
  await confirmAndExpectCredits("950");
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

test("shows clear blocker messages for grace, cancellation set, and sales closed", () => {
  const noopPreview = () => Promise.resolve<UpgradePreviewResult>({ status: "refused", reason: "not_available" });
  const noopConfirm = () => Promise.resolve<UpgradeStartResult>({ status: "refused", reason: "not_available" });
  assertUpgradeBlockers(
    (state, salesOpen) => makeMonthlyPanel({ state, salesOpen, onPreview: noopPreview, onConfirm: noopConfirm }),
    "Upgrade to Plus (Monthly)",
  );
  expect(screen.queryByRole("button", { name: "Upgrade to Plus (Monthly)" })).toBeNull();
});

test("shows payment failed error and handles action-required redirect", async () => {
  const onConfirm = vi.fn<MonthlyConfirmFn>();
  const onRedirect = vi.fn<(url: string) => void>();
  await assertPaymentFailedThenActionRequired({
    panel: makeMonthlyPanel({
      onConfirm,
      onRedirect,
      onPreview: () => Promise.resolve({ ...okMonthlyPreview, taxCents: 0, totalCents: 2900 }),
    }),
    buttonName: "Upgrade to Plus (Monthly)",
    failureMessage: "Your upgrade payment failed. Your current plan, terms, and credits have not changed.",
    actionUrl: "https://checkout.dodopayments.com/confirm/3ds_1",
    onConfirm,
    onRedirect,
  });
  expect(onConfirm).toHaveBeenCalledTimes(2);
  expect(onRedirect).toHaveBeenCalledWith("https://checkout.dodopayments.com/confirm/3ds_1");
});
