// @vitest-environment jsdom
import { defaultPublicContent, formatCopy, formatDateTime } from "@acme/config";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { plusMonthlyOption, renderWithUi, testLocalization } from "./billing-change-test-helpers.tsx";
import {
  PendingChangeSectionBody,
  type PendingActionControls,
  type PendingRenewalChangeView,
} from "./billing-pending-change-views.tsx";

const copy = defaultPublicContent.copy;
const effectiveAt = "2027-04-10T09:00:00.000Z";
const pendingView: PendingRenewalChangeView = {
  kind: "renewal",
  planKey: "starter",
  intervalMonths: 1,
  usdCents: 1500,
  taxIncluded: false,
  monthlyCredits: 300,
  effectiveAt,
  status: "pending",
  droppedOnFailure: false,
};
const target = { label: "Starter", interval: "Monthly" };

function makeActions(overrides: Partial<PendingActionControls> = {}): PendingActionControls {
  return {
    replacing: false,
    savingOptionKey: undefined,
    removing: false,
    refusal: undefined,
    error: undefined,
    removedNotice: false,
    busy: false,
    handleSelect: vi.fn(() => Promise.resolve()),
    handleRemove: vi.fn(() => Promise.resolve()),
    toggleReplace: vi.fn(),
    ...overrides,
  };
}

afterEach(cleanup);

function renderBody(overrides: Partial<Parameters<typeof PendingChangeSectionBody>[0]> = {}) {
  return renderWithUi(
    <PendingChangeSectionBody
      actions={makeActions()}
      copy={copy}
      localization={testLocalization}
      options={[plusMonthlyOption]}
      pending={pendingView}
      subscriptionState="active"
      target={target}
      {...overrides}
    />,
  );
}

test("renders pending change details and fires replace and remove callbacks", () => {
  const actions = makeActions();
  const formattedDate = formatDateTime(effectiveAt, testLocalization);
  renderBody({ actions });
  expect(screen.getByRole("heading", { name: "Starter (Monthly)" }).textContent).toBe("Starter (Monthly)");
  expect(screen.getByText(`$15.00 ${copy.plusTaxLabel}`).textContent).toBe(`$15.00 ${copy.plusTaxLabel}`);
  expect(screen.getByText(formattedDate).textContent).toBe(formattedDate);
  fireEvent.click(screen.getByRole("button", { name: copy.billingRenewalChangeReplaceActionLabel }));
  fireEvent.click(screen.getByRole("button", { name: copy.billingRenewalChangeRemoveActionLabel }));
  expect(actions.toggleReplace).toHaveBeenCalledTimes(1);
  expect(actions.handleRemove).toHaveBeenCalledTimes(1);
});

test("renders dropped notice, tax-included price, and removes replace action during grace", () => {
  const dropped: PendingRenewalChangeView = {
    ...pendingView,
    taxIncluded: true,
    status: "failed",
    droppedOnFailure: true,
  };
  renderBody({ actions: makeActions({ removing: true }), pending: dropped, subscriptionState: "grace" });
  const droppedBody = formatCopy(copy.billingRenewalChangeDroppedBody, {
    plan: target.label,
    interval: target.interval,
  });
  expect(screen.getByText(copy.billingRenewalChangeDroppedHeading).textContent).toBe(
    copy.billingRenewalChangeDroppedHeading,
  );
  expect(screen.getByText(droppedBody).textContent).toBe(droppedBody);
  expect(screen.getByText(`$15.00 ${copy.taxIncludedLabel}`).textContent).toBe(`$15.00 ${copy.taxIncludedLabel}`);
  expect(screen.queryByRole("button", { name: copy.billingRenewalChangeReplaceActionLabel })).toBeNull();
  expect(screen.getByRole("button", { name: copy.billingRenewalChangeRemovingLabel }).textContent).toBe(
    copy.billingRenewalChangeRemovingLabel,
  );
});

test("renders refusal, error, and removed notice alerts", () => {
  renderBody({
    actions: makeActions({ refusal: "same_plan", error: "Could not save change", removedNotice: true }),
  });
  expect(screen.getByText(copy.billingRenewalChangeSamePlanMessage).textContent).toBe(
    copy.billingRenewalChangeSamePlanMessage,
  );
  expect(screen.getByText("Could not save change").textContent).toBe("Could not save change");
  expect(screen.getByText(copy.billingRenewalChangeRemovedMessage).textContent).toBe(
    copy.billingRenewalChangeRemovedMessage,
  );
});

test("shows replacement heading and grid only when replacing a pending change", () => {
  const actions = makeActions({ replacing: true });
  renderBody({ actions });
  expect(
    screen.getByRole("heading", { name: copy.billingRenewalChangeChooseReplacementHeading }).textContent,
  ).toBe(copy.billingRenewalChangeChooseReplacementHeading);
  expect(screen.getByRole("button", { name: copy.billingRenewalChangeCancelReplaceLabel }).textContent).toBe(
    copy.billingRenewalChangeCancelReplaceLabel,
  );
  fireEvent.click(screen.getByRole("button", { name: "Switch to Plus (Monthly) at renewal" }));
  expect(actions.handleSelect).toHaveBeenCalledWith(plusMonthlyOption);
});

test("shows options grid without pending change only when active and options are present", () => {
  const active = renderBody({ pending: undefined, target: { label: "", interval: "" } });
  expect(screen.getByRole("button", { name: "Switch to Plus (Monthly) at renewal" }).textContent).toBe(
    "Switch to Plus (Monthly) at renewal",
  );
  active.unmount();

  renderBody({ pending: undefined, subscriptionState: "grace", target: { label: "", interval: "" } });
  expect(screen.queryByRole("button", { name: "Switch to Plus (Monthly) at renewal" })).toBeNull();
});
