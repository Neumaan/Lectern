import { defaultLocalization, defaultPublicContent, type PublicLocalization } from "@acme/config";
import { UiKitProvider } from "@acme/ui";
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { expect } from "vitest";
import type {
  BillingCatalogPlan,
  BillingChangeOption,
  BillingSubscriptionState,
} from "./billing-change-shared.tsx";

export const testLocalization: PublicLocalization = defaultLocalization;

export function renderWithUi(ui: ReactElement) {
  return render(
    <UiKitProvider labels={defaultPublicContent.uiLabels} localization={testLocalization}>
      {ui}
    </UiKitProvider>,
  );
}

export const testCatalogPlans: readonly BillingCatalogPlan[] = [
  {
    key: "starter",
    label: "Starter",
    monthlyCredits: 300,
    prices: [
      { intervalMonths: 1, usdCents: 1500, taxIncluded: false, forSale: true },
      { intervalMonths: 12, usdCents: 14400, taxIncluded: false, forSale: true },
    ],
  },
  {
    key: "plus",
    label: "Plus",
    monthlyCredits: 750,
    prices: [
      { intervalMonths: 1, usdCents: 2900, taxIncluded: false, forSale: true },
      { intervalMonths: 12, usdCents: 28800, taxIncluded: false, forSale: true },
    ],
  },
  {
    key: "pro",
    label: "Pro",
    monthlyCredits: 1800,
    prices: [
      { intervalMonths: 1, usdCents: 5900, taxIncluded: false, forSale: true },
      { intervalMonths: 12, usdCents: 58800, taxIncluded: false, forSale: true },
    ],
  },
];

export const plusMonthlyOption: BillingChangeOption = {
  planKey: "plus",
  planLabel: "Plus",
  intervalMonths: 1,
  usdCents: 2900,
  taxIncluded: false,
  monthlyCredits: 750,
  forSale: true,
};

export const plusAnnualOption: BillingChangeOption = {
  planKey: "plus",
  planLabel: "Plus",
  intervalMonths: 12,
  usdCents: 28800,
  taxIncluded: false,
  monthlyCredits: 750,
  forSale: true,
};

export function assertUpgradeBlockers(
  renderPanel: (state: BillingSubscriptionState["state"], salesOpen: boolean) => ReactElement,
  buttonName: string,
) {
  const { rerender } = render(renderPanel("grace", true));
  expect(screen.getByText("Fix your renewal payment before upgrading your plan.").textContent).toBe(
    "Fix your renewal payment before upgrading your plan.",
  );
  expect(screen.queryByRole("button", { name: buttonName })).toBeNull();

  rerender(renderPanel("ending", true));
  expect(screen.getByText("Undo your scheduled cancellation before upgrading your plan.").textContent).toBe(
    "Undo your scheduled cancellation before upgrading your plan.",
  );

  rerender(renderPanel("active", false));
  expect(screen.getByText("Upgrades are paused while new sales are closed. Try again later.").textContent).toBe(
    "Upgrades are paused while new sales are closed. Try again later.",
  );
}
