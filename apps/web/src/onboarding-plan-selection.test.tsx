// @vitest-environment jsdom
import type { PrivateAccountClient } from "@acme/api-contract";
import {
  defaultLocalization,
  defaultOnboardingCopy,
  defaultPublicContent,
  type RememberedChoices,
} from "@acme/config";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { routePath, rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

type Overview = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>;

const copy = defaultPublicContent.copy;
const labels = defaultOnboardingCopy;
const harness = setupPageHarness(
  async () => (await import("./onboarding-plan-selection.tsx")).OnboardingPlanSelection,
);

const offerPlans: Overview["plans"] = [
  {
    key: "plus",
    label: "Plus",
    monthlyCredits: 750,
    prices: [
      { intervalMonths: 1, usdCents: 3000, taxIncluded: false, forSale: true },
      { intervalMonths: 12, usdCents: 28800, taxIncluded: false, forSale: true },
    ],
  },
  {
    key: "growth",
    label: "Growth",
    monthlyCredits: 900,
    prices: [
      { intervalMonths: 1, usdCents: 3900, taxIncluded: true, forSale: true },
      { intervalMonths: 12, usdCents: 39000, taxIncluded: true, forSale: false },
    ],
  },
];

const baseOverview: Overview = {
  salesOpen: true,
  plans: offerPlans,
  packs: [],
};

const baseRemembered: RememberedChoices = {
  choices: { plan: "plus", interval: "monthly" },
  unavailable: [],
  expired: false,
};

function renderSelection(overview: Overview = baseOverview, remembered: RememberedChoices = baseRemembered) {
  const OnboardingPlanSelection = harness.state.page;
  return render(
    <OnboardingPlanSelection
      overview={overview}
      remembered={remembered}
      copy={copy}
      labels={labels}
      localization={defaultLocalization}
    />,
  );
}

test("uses first-plan heading without subscription and choose-plan heading with subscription", () => {
  const firstRender = renderSelection();
  expect(screen.getByRole("heading", { name: labels.firstPlanHeading }).tagName).toBe("H2");
  firstRender.unmount();

  renderSelection({
    ...baseOverview,
    subscription: {
      state: "ended",
      paidAccess: false,
      planKey: "starter",
      intervalMonths: 1,
      monthlyCredits: 300,
      renewalStatus: "cancelled",
      keptActions: ["view", "delete", "revoke"],
    },
  });
  expect(screen.getByRole("heading", { name: labels.choosePlanHeading }).tagName).toBe("H2");
});

test("shows empty message when no plans are offered and sales-closed alert when sales are closed", () => {
  const emptyRender = renderSelection({ salesOpen: true, plans: [], packs: [] });
  expect(screen.getByText(copy.billingEmptyMessage).tagName).toBe("P");
  expect(screen.queryByRole("button", { name: labels.checkoutLabel })).toBeNull();
  emptyRender.unmount();

  renderSelection({ ...baseOverview, salesOpen: false });
  expect(screen.getByRole("status").textContent).toContain(copy.billingSalesClosedMessage);
  expect(screen.getByRole("button", { name: labels.checkoutLabel }).hasAttribute("disabled")).toBe(true);
});

test("detects changed price, tax or credit terms and resets acceptance when selection changes", () => {
  renderSelection(baseOverview, {
    ...baseRemembered,
    originalPrice: { usdCents: 1200, taxIncluded: false, monthlyCredits: 300 },
  });

  expect(screen.getByRole("heading", { name: labels.changedTermsHeading }).tagName).toBe("H3");
  const button = screen.getByRole("button", { name: labels.checkoutLabel });
  expect(button.hasAttribute("disabled")).toBe(true);

  const accept = screen.getByRole<HTMLInputElement>("checkbox", { name: labels.acceptTermsLabel });
  fireEvent.click(accept);
  expect(accept.checked).toBe(true);
  expect(button.hasAttribute("disabled")).toBe(false);

  // Switching to an interval that is not the remembered choice clears the changed-terms notice and acceptance.
  fireEvent.change(screen.getByRole("combobox", { name: labels.intervalLabel }), { target: { value: "12" } });
  expect(screen.queryByRole("heading", { name: labels.changedTermsHeading })).toBeNull();
  expect(button.hasAttribute("disabled")).toBe(false);

  // Switching back shows changed terms again with the checkbox unchecked.
  fireEvent.change(screen.getByRole("combobox", { name: labels.intervalLabel }), { target: { value: "1" } });
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: labels.acceptTermsLabel }).checked).toBe(false);
  expect(button.hasAttribute("disabled")).toBe(true);
});

test("disables checkout when the selected price is not for sale or a remembered item is unavailable", () => {
  const unavailableRender = renderSelection(baseOverview, {
    ...baseRemembered,
    unavailable: ["template"],
  });
  expect(screen.getByRole("button", { name: labels.checkoutLabel }).hasAttribute("disabled")).toBe(true);
  unavailableRender.unmount();

  renderSelection(baseOverview, {
    choices: { plan: "growth", interval: "annual" },
    unavailable: [],
    expired: false,
  });
  expect(screen.getByRole("button", { name: labels.checkoutLabel }).hasAttribute("disabled")).toBe(true);
});

test("submits the selected plan and displays refusal feedback from the checkout endpoint", async () => {
  const requests: Array<{ path: string; body: unknown }> = [];
  harness.respondWith(async (request) => {
    requests.push({ path: routePath(request), body: await request.json() });
    return rpcJson({ status: "refused", reason: "sales_closed" });
  });

  renderSelection();
  fireEvent.click(screen.getByRole("radio", { name: /Growth/ }));
  fireEvent.click(screen.getByRole("button", { name: labels.checkoutLabel }));

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain(copy.billingSalesClosedMessage);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.path).toBe("/private/rpc/billing/checkout/plan");
  expect(requests[0]?.body).toMatchObject({
    json: { planKey: "growth", intervalMonths: 1 },
  });
});
