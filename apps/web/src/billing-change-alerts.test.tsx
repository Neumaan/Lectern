// @vitest-environment jsdom
import { defaultPublicContent, formatCopy, formatDateTime } from "@acme/config";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { UpgradePreviewCard, UpgradeStatusAlerts } from "./billing-change-alerts.tsx";
import { upgradeRefusalMessageKey } from "./billing-change-shared.tsx";
import {
  plusAnnualOption,
  plusMonthlyOption,
  renderWithUi,
  testLocalization,
} from "./billing-change-test-helpers.tsx";

const copy = defaultPublicContent.copy;
const renewalDate = "2027-03-15T10:00:00.000Z";

afterEach(cleanup);

test("UpgradeStatusAlerts renders nothing when no status props are active", () => {
  const { container } = renderWithUi(
    <UpgradeStatusAlerts
      actionUrl={undefined}
      blocker={undefined}
      copy={copy}
      error={undefined}
      loadingLabel="Loading preview"
      loadingPreview={false}
      localization={testLocalization}
      refusal={undefined}
      refusalMap={upgradeRefusalMessageKey}
      success={undefined}
    />,
  );
  expect(container.textContent).toBe("");
});

test("UpgradeStatusAlerts renders blocker, refusal, error, action link, success, and loading output", () => {
  const actionUrl = "https://checkout.dodopayments.com/confirm/3ds_alert";
  renderWithUi(
    <UpgradeStatusAlerts
      actionUrl={actionUrl}
      blocker="sales_closed"
      copy={copy}
      error="Network issue"
      loadingLabel="Calculating upgrade"
      loadingPreview={true}
      localization={testLocalization}
      refusal="payment_failed"
      refusalMap={upgradeRefusalMessageKey}
      success={{ credits: 950, date: renewalDate, template: copy.billingUpgradeSuccessMessage }}
    />,
  );
  const formattedDate = formatDateTime(renewalDate, testLocalization);
  expect(screen.getByText(copy.billingUpgradeSalesClosedMessage).textContent).toBe(
    copy.billingUpgradeSalesClosedMessage,
  );
  expect(screen.getByText(copy.billingUpgradePaymentFailedMessage).textContent).toBe(
    copy.billingUpgradePaymentFailedMessage,
  );
  expect(screen.getByText("Network issue").textContent).toBe("Network issue");
  expect(screen.getByRole("link", { name: copy.billingUpgradeActionRequiredLinkLabel }).getAttribute("href")).toBe(
    actionUrl,
  );
  const expectedSuccess = formatCopy(copy.billingUpgradeSuccessMessage, { credits: "950", date: formattedDate });
  expect(screen.getByText(expectedSuccess).textContent).toBe(expectedSuccess);
  expect(screen.getByText("Calculating upgrade").closest("output")?.textContent).toBe(
    "LoadingCalculating upgrade",
  );
});

function renderPreview(overrides: Partial<Parameters<typeof UpgradePreviewCard>[0]> = {}) {
  const onConfirm = overrides.onConfirm ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  renderWithUi(
    <UpgradePreviewCard
      addedCredits={750}
      addedCreditsLabel="Added credits"
      chargeCents={2900}
      chargeLabel="Prorated charge"
      confirming={false}
      copy={copy}
      keptCredits={200}
      localization={testLocalization}
      onCancel={onCancel}
      onConfirm={onConfirm}
      option={plusMonthlyOption}
      renewalDate={renewalDate}
      renewalDateLabel="New renewal date"
      taxCents={290}
      taxIncluded={false}
      totalCents={3190}
      totalCreditsAfter={950}
      {...overrides}
    />,
  );
  return { onConfirm, onCancel };
}

test("UpgradePreviewCard displays tax-excluded amounts, refund description, and triggers callbacks", () => {
  const { onConfirm, onCancel } = renderPreview();
  expect(screen.getByRole("heading", { name: "Review upgrade to Plus (Monthly)" }).textContent).toBe(
    "Review upgrade to Plus (Monthly)",
  );
  expect(screen.getByText(`$29.00 ${copy.plusTaxLabel}`).textContent).toBe(`$29.00 ${copy.plusTaxLabel}`);
  expect(screen.getByText("$2.90").textContent).toBe("$2.90");
  expect(screen.getByText("$31.90").textContent).toBe("$31.90");
  expect(screen.getByText(formatDateTime(renewalDate, testLocalization)).textContent).toBe(
    formatDateTime(renewalDate, testLocalization),
  );
  const confirmButton = screen.getByRole("button", { name: copy.billingUpgradeConfirmActionLabel });
  const describedBy = confirmButton.getAttribute("aria-describedby") ?? "";
  expect(document.getElementById(describedBy)?.textContent).toBe(copy.billingRefundRule);
  fireEvent.click(confirmButton);
  fireEvent.click(screen.getByRole("button", { name: copy.billingUpgradeCancelActionLabel }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  expect(onCancel).toHaveBeenCalledTimes(1);
});

test("UpgradePreviewCard shows tax-included label, next-month credits, and pending disabled buttons", () => {
  renderPreview({
    addedCredits: 450,
    chargeCents: 13200,
    chargeLabel: "Charge today",
    confirming: true,
    nextMonthCredits: 750,
    option: plusAnnualOption,
    renewalDateLabel: "Renewal date",
    taxCents: 0,
    taxIncluded: true,
    totalCents: 13200,
    totalCreditsAfter: 650,
  });
  expect(screen.getByText(`$132.00 ${copy.taxIncludedLabel}`).textContent).toBe(
    `$132.00 ${copy.taxIncludedLabel}`,
  );
  expect(screen.getByText(copy.billingAnnualUpgradeNextMonthCreditsLabel).textContent).toBe(
    copy.billingAnnualUpgradeNextMonthCreditsLabel,
  );
  expect(screen.getByText("750").textContent).toBe("750");
  const pendingButton = screen.getByRole("button", { name: copy.billingUpgradeConfirmPendingLabel });
  expect(pendingButton.getAttribute("aria-disabled")).toBe("true");
});
