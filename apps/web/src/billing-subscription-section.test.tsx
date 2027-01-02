// @vitest-environment jsdom
import type { PrivateAccountClient } from "@acme/api-contract";
import { defaultPublicContent } from "@acme/config";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderWithUi, testCatalogPlans, testLocalization } from "./billing-change-test-helpers.tsx";
import type { Subscription } from "./billing-subscription.tsx";
import { rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

type Overview = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>;
const copy = defaultPublicContent.copy;
const renewalDate = "2028-01-10T09:00:00.000Z";
const graceEndsAt = "2027-02-17T09:00:00.000Z";

const harness = setupPageHarness(async () => {
  const mod = await import("./billing-subscription-section.tsx");
  return mod;
});

function makeSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    state: "active",
    paidAccess: true,
    planKey: "starter",
    intervalMonths: 1,
    monthlyCredits: 300,
    renewalStatus: "ok",
    keptActions: ["view", "delete", "revoke"],
    periodEnd: "2027-02-10T09:00:00.000Z",
    ...overrides,
  };
}

function makeOverview(subscription?: Subscription, salesOpen = true): Overview {
  return {
    salesOpen,
    plans: testCatalogPlans.map((plan) => ({ ...plan, prices: [...plan.prices] })),
    packs: [],
    ...(subscription === undefined ? {} : { subscription }),
  };
}

test("isLiveSubscription distinguishes live subscriptions from undefined and ended", () => {
  const { isLiveSubscription } = harness.state.page;
  expect(isLiveSubscription(undefined)).toBe(false);
  expect(isLiveSubscription(makeSubscription({ state: "ended", paidAccess: false }))).toBe(false);
  expect(isLiveSubscription(makeSubscription({ state: "active" }))).toBe(true);
  expect(isLiveSubscription(makeSubscription({ state: "ending" }))).toBe(true);
  expect(isLiveSubscription(makeSubscription({ state: "grace" }))).toBe(true);
});

test("renders nothing without a subscription and renders ended notice when paid access ended", () => {
  const { SubscriptionSection } = harness.state.page;
  const empty = renderWithUi(
    <SubscriptionSection copy={copy} localization={testLocalization} overview={makeOverview(undefined)} />,
  );
  expect(empty.container.textContent).toBe("");
  empty.unmount();

  const ended = makeSubscription({ state: "ended", paidAccess: false, keptActions: ["view", "delete"] });
  renderWithUi(<SubscriptionSection copy={copy} localization={testLocalization} overview={makeOverview(ended)} />);
  expect(screen.getByText(copy.billingEndedHeading).textContent).toBe(copy.billingEndedHeading);
  expect(screen.getByRole("status").textContent).toContain("view decks, delete decks");
});

test("renders confirming and failed grace notices with current plan panel", () => {
  const { SubscriptionSection } = harness.state.page;
  const confirming = makeSubscription({ state: "grace", renewalStatus: "confirming", graceEndsAt });
  const first = renderWithUi(
    <SubscriptionSection copy={copy} localization={testLocalization} overview={makeOverview(confirming, false)} />,
  );
  expect(screen.getByText(copy.billingConfirmingRenewalMessage).textContent).toBe(
    copy.billingConfirmingRenewalMessage,
  );
  expect(screen.queryByText(copy.billingPaymentProblemHeading)).toBeNull();
  first.unmount();

  const failed = makeSubscription({ state: "grace", renewalStatus: "failed", graceEndsAt, keptActions: ["view"] });
  renderWithUi(
    <SubscriptionSection copy={copy} localization={testLocalization} overview={makeOverview(failed, true)} />,
  );
  const alert = screen.getAllByRole("alert")[0];
  expect(alert?.textContent).toContain(copy.billingPaymentProblemHeading);
  expect(alert?.textContent).toContain("view decks");
  expect(screen.getByRole("heading", { name: "Starter plan", level: 2 }).textContent).toBe("Starter plan");
});

test("renders monthly upgrade options for active monthly subscription", () => {
  const { SubscriptionSection } = harness.state.page;
  renderWithUi(
    <SubscriptionSection
      copy={copy}
      localization={testLocalization}
      overview={makeOverview(makeSubscription())}
    />,
  );
  expect(screen.getByRole("heading", { name: "Starter plan", level: 2 }).textContent).toBe("Starter plan");
  expect(screen.getByRole("button", { name: "Upgrade to Plus (Monthly)" }).textContent).toBe(
    "Upgrade to Plus (Monthly)",
  );
});

test("surfaces refusal when annual below-minimum fallback scheduling at renewal is refused", async () => {
  const { SubscriptionSection } = harness.state.page;
  const annualSub = makeSubscription({ intervalMonths: 12 });
  harness.respondWith((request) => {
    if (request.url.includes("previewAnnual")) {
      return rpcJson({
        status: "below_minimum",
        offerAtRenewal: true,
        renewalDate,
        keptCredits: 200,
        nextMonthCredits: 750,
      });
    }
    if (request.url.includes("renewalChange/schedule")) {
      return rpcJson({ status: "refused", reason: "same_plan" });
    }
    return rpcJson({}, 404);
  });
  renderWithUi(
    <SubscriptionSection copy={copy} localization={testLocalization} overview={makeOverview(annualSub)} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Upgrade to Plus (Annual)" }));
  fireEvent.click(await screen.findByRole("button", { name: copy.billingAnnualUpgradeScheduleAtRenewalLabel }));
  await waitFor(() => {
    expect(screen.getByText(copy.billingRenewalChangeSamePlanMessage).textContent).toBe(
      copy.billingRenewalChangeSamePlanMessage,
    );
  });
});
