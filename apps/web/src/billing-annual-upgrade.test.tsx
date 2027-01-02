// @vitest-environment jsdom
import { formatDateTime } from "@acme/config";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import {
  annualUpgradeOptions,
  BillingAnnualUpgradePanel,
  type AnnualUpgradePreviewResult,
  type AnnualUpgradeStartResult,
} from "./billing-annual-upgrade.tsx";
import type { BillingSubscriptionState } from "./billing-change-shared.tsx";
import {
  assertUpgradeBlockers,
  plusAnnualOption,
  renderWithUi,
  testCatalogPlans,
  testLocalization,
} from "./billing-change-test-helpers.tsx";
import {
  assertPaymentFailedThenActionRequired,
  confirmAndExpectCredits,
  expectTextsPresent,
  openUpgradeReview,
  upgradePanelProps,
} from "./tests/billing-upgrade-helpers.tsx";

const renewalDate = "2028-01-10T09:00:00.000Z";
const starterAndPlusPlans = testCatalogPlans.slice(0, 2);
const activeAnnualSub = { state: "active", planKey: "starter", intervalMonths: 12, monthlyCredits: 300 } as const;

type AnnualPreviewFn = (choice: {
  planKey: string;
  intervalMonths: number;
}) => Promise<AnnualUpgradePreviewResult>;
type AnnualConfirmFn = (choice: {
  requestKey: string;
  planKey: string;
  intervalMonths: number;
}) => Promise<AnnualUpgradeStartResult>;

const okAnnualPreview: AnnualUpgradePreviewResult = {
  status: "ok",
  chargeCents: 13_200,
  taxCents: 1_320,
  totalCents: 14_520,
  currency: "USD",
  taxIncluded: false,
  keptCredits: 200,
  addedCredits: 450,
  totalCreditsAfter: 650,
  nextMonthCredits: 750,
  renewalDate,
};

afterEach(cleanup);

test("annualUpgradeOptions offers only higher-credit annual plans", () => {
  const options = annualUpgradeOptions(
    { planKey: "starter", intervalMonths: 12, monthlyCredits: 300 },
    starterAndPlusPlans,
  );
  expect(options.map((option) => [option.planKey, option.intervalMonths])).toEqual([["plus", 12]]);
  expect(
    annualUpgradeOptions({ planKey: "starter", intervalMonths: 1, monthlyCredits: 300 }, starterAndPlusPlans),
  ).toEqual([]);
});

function makeAnnualPanel(overrides: {
  state?: "active" | "ending" | "grace" | "ended" | undefined;
  salesOpen?: boolean | undefined;
  onPreview: AnnualPreviewFn;
  onConfirm: AnnualConfirmFn;
  onScheduleAtRenewal?: ((choice: { planKey: string; intervalMonths: number }) => void) | undefined;
  onRedirect?: ((url: string) => void) | undefined;
}) {
  const subscription: BillingSubscriptionState = activeAnnualSub;
  const shared = upgradePanelProps({ subscription, option: plusAnnualOption }, overrides);
  return <BillingAnnualUpgradePanel {...shared} onScheduleAtRenewal={overrides.onScheduleAtRenewal} />;
}

test("preview shows ~$132 charge, unchanged renewal date, prorated delta, next-month credits, and refund rule", async () => {
  const onPreview = vi.fn<AnnualPreviewFn>(() => Promise.resolve(okAnnualPreview));
  const onConfirm = vi.fn<AnnualConfirmFn>(() =>
    Promise.resolve({
      status: "ok",
      renewalDate,
      addedCredits: 450,
      totalCreditsAfter: 650,
      nextMonthCredits: 750,
    }),
  );
  renderWithUi(makeAnnualPanel({ onPreview, onConfirm }));
  await openUpgradeReview("Upgrade to Plus (Annual)", "Review upgrade to Plus (Annual)");
  expect(onPreview).toHaveBeenCalledWith({ planKey: "plus", intervalMonths: 12 });
  expectTextsPresent([
    "$132.00 plus tax",
    "$13.20",
    "$145.20",
    formatDateTime(renewalDate, testLocalization),
    "200",
    "450",
    "650",
    "750",
  ]);
  await confirmAndExpectCredits("650");
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

test("offers change at next renewal when prorated difference is below minimum charge", async () => {
  const onPreview = () =>
    Promise.resolve<AnnualUpgradePreviewResult>({
      status: "below_minimum",
      offerAtRenewal: true,
      renewalDate,
      keptCredits: 200,
      nextMonthCredits: 750,
    });
  const onConfirm = vi.fn<AnnualConfirmFn>();
  const onScheduleAtRenewal = vi.fn<(choice: { planKey: string; intervalMonths: number }) => void>();
  renderWithUi(makeAnnualPanel({ onPreview, onConfirm, onScheduleAtRenewal }));
  fireEvent.click(screen.getByRole("button", { name: "Upgrade to Plus (Annual)" }));
  await waitFor(() => {
    expect(screen.getByRole("heading", { name: "Charge is below the minimum" }).textContent).toBe(
      "Charge is below the minimum",
    );
  });
  fireEvent.click(screen.getByRole("button", { name: "Change at next renewal instead" }));
  expect(onScheduleAtRenewal).toHaveBeenCalledWith({ planKey: "plus", intervalMonths: 12 });
  expect(onConfirm).not.toHaveBeenCalled();
});

test("shows blocker states for grace, cancellation set, and sales closed", () => {
  const noopPreview = () =>
    Promise.resolve<AnnualUpgradePreviewResult>({ status: "refused", reason: "not_available" });
  const noopConfirm = () =>
    Promise.resolve<AnnualUpgradeStartResult>({ status: "refused", reason: "not_available" });
  assertUpgradeBlockers(
    (state, salesOpen) => makeAnnualPanel({ state, salesOpen, onPreview: noopPreview, onConfirm: noopConfirm }),
    "Upgrade to Plus (Annual)",
  );
  expect(screen.queryByRole("button", { name: "Upgrade to Plus (Annual)" })).toBeNull();
});

test("shows payment failed error and handles action-required redirect", async () => {
  const onConfirm = vi.fn<AnnualConfirmFn>();
  const onRedirect = vi.fn<(url: string) => void>();
  await assertPaymentFailedThenActionRequired({
    panel: makeAnnualPanel({
      onConfirm,
      onRedirect,
      onPreview: () => Promise.resolve({ ...okAnnualPreview, taxCents: 0, totalCents: 13_200 }),
    }),
    buttonName: "Upgrade to Plus (Annual)",
    failureMessage: "Your upgrade payment failed. Your current annual plan, terms, and credits have not changed.",
    actionUrl: "https://checkout.dodopayments.com/confirm/3ds_ann_1",
    onConfirm,
    onRedirect,
  });
  expect(onConfirm).toHaveBeenCalledTimes(2);
  expect(onRedirect).toHaveBeenCalledWith("https://checkout.dodopayments.com/confirm/3ds_ann_1");
});
