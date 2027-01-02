// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { type BillingChangeOption, upgradeRefusalMessageKey } from "./billing-change-shared.tsx";
import { plusMonthlyOption, renderWithUi, testLocalization } from "./billing-change-test-helpers.tsx";
import { PlanOptionsGrid, UpgradePanelSection } from "./billing-change-views.tsx";

const copy = defaultPublicContent.copy;
const unavailableOption: BillingChangeOption = {
  planKey: "pro",
  planLabel: "Pro",
  intervalMonths: 12,
  usdCents: 58800,
  taxIncluded: true,
  monthlyCredits: 1800,
  forSale: false,
};

function makeFlow(overrides: Partial<Parameters<typeof UpgradePanelSection>[0]["flow"]> = {}) {
  return {
    headingId: "upgrade-heading",
    actionUrl: undefined,
    error: undefined,
    loadingPreview: false,
    confirming: false,
    refusal: undefined,
    selected: undefined,
    selectOption: vi.fn(() => Promise.resolve()),
    confirmUpgrade: vi.fn(() => Promise.resolve()),
    cancelSelection: vi.fn(),
    ...overrides,
  };
}

const sectionLabels = {
  heading: "Upgrade your plan",
  intro: "Move to a higher plan.",
  loadingLabel: "Loading preview",
  refusalMap: upgradeRefusalMessageKey,
  preview: {
    addedCreditsLabel: "Added credits",
    chargeLabel: "Charge today",
    renewalDateLabel: "New renewal date",
  },
};

afterEach(cleanup);

test("PlanOptionsGrid renders for-sale buttons, tax labels, pending text, and not-for-sale notice", () => {
  const onSelect = vi.fn();
  renderWithUi(
    <PlanOptionsGrid
      copy={copy}
      disabled={false}
      localization={testLocalization}
      onSelect={onSelect}
      options={[plusMonthlyOption, unavailableOption]}
      pendingLabel="Saving..."
      savingOptionKey="plus:1"
      selectTemplate={copy.billingUpgradeSelectActionLabel}
    />,
  );
  expect(screen.getByText("$29.00").textContent).toBe("$29.00");
  expect(screen.getByText("$588.00").textContent).toBe("$588.00");
  expect(screen.getByText(copy.billingNotForSaleMessage).textContent).toBe(copy.billingNotForSaleMessage);
  fireEvent.click(screen.getByRole("button", { name: "Saving..." }));
  expect(onSelect).toHaveBeenCalledWith(plusMonthlyOption);
});

test("PlanOptionsGrid disables option buttons when disabled is true", () => {
  renderWithUi(
    <PlanOptionsGrid
      copy={copy}
      disabled={true}
      localization={testLocalization}
      onSelect={vi.fn()}
      options={[plusMonthlyOption]}
      selectTemplate={copy.billingUpgradeSelectActionLabel}
    />,
  );
  const button = screen.getByRole("button", { name: "Upgrade to Plus (Monthly)" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
});

function renderPanel(overrides: Partial<Parameters<typeof UpgradePanelSection>[0]> = {}) {
  return renderWithUi(
    <UpgradePanelSection
      blocker={undefined}
      copy={copy}
      flow={makeFlow()}
      labels={sectionLabels}
      localization={testLocalization}
      options={[plusMonthlyOption]}
      preview={undefined}
      success={undefined}
      {...overrides}
    />,
  );
}

test("UpgradePanelSection renders options and wires selectOption when unblocked", () => {
  const flow = makeFlow();
  renderPanel({ flow });
  expect(screen.getByRole("heading", { name: "Upgrade your plan" }).textContent).toBe("Upgrade your plan");
  fireEvent.click(screen.getByRole("button", { name: "Upgrade to Plus (Monthly)" }));
  expect(flow.selectOption).toHaveBeenCalledWith(plusMonthlyOption);
});

test("UpgradePanelSection hides options and shows blocker alert when blocked", () => {
  renderPanel({ blocker: "in_grace" });
  expect(screen.getByText(copy.billingUpgradeGraceBlockedMessage).textContent).toBe(
    copy.billingUpgradeGraceBlockedMessage,
  );
  expect(screen.queryByRole("button", { name: "Upgrade to Plus (Monthly)" })).toBeNull();
});

test("UpgradePanelSection renders preview card and children when an option is selected", () => {
  const flow = makeFlow({ selected: plusMonthlyOption });
  renderPanel({
    flow,
    preview: {
      chargeCents: 2900,
      taxCents: 290,
      totalCents: 3190,
      taxIncluded: false,
      keptCredits: 200,
      addedCredits: 750,
      totalCreditsAfter: 950,
      renewalDate: "2027-02-20T09:00:00.000Z",
    },
    children: <p>Extra panel note</p>,
  });
  expect(screen.getByText("Extra panel note").textContent).toBe("Extra panel note");
  expect(screen.queryByRole("button", { name: "Upgrade to Plus (Monthly)" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: copy.billingUpgradeConfirmActionLabel }));
  fireEvent.click(screen.getByRole("button", { name: copy.billingUpgradeCancelActionLabel }));
  expect(flow.confirmUpgrade).toHaveBeenCalledTimes(1);
  expect(flow.cancelSelection).toHaveBeenCalledTimes(1);
});
