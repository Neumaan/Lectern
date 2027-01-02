// @vitest-environment jsdom
import { formatDateTime } from "@acme/config";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { renderWithUi, testCatalogPlans, testLocalization } from "./billing-change-test-helpers.tsx";
import {
  PendingRenewalChangePanel,
  renewalChangeOptions,
  type PendingRenewalChangeView,
  type RemovePendingChangeResult,
  type ScheduleRenewalChangeResult,
} from "./billing-pending-change.tsx";

const effectiveAt = "2027-02-10T09:00:00.000Z";
const proMonthly = { planKey: "pro", intervalMonths: 1, monthlyCredits: 1800 };
const plusMonthly = { planKey: "plus", intervalMonths: 1, monthlyCredits: 750 };

const pendingStarter: PendingRenewalChangeView = {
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

type ScheduleFn = (choice: {
  requestKey: string;
  planKey: string;
  intervalMonths: number;
}) => Promise<ScheduleRenewalChangeResult>;
type RemoveFn = (choice: { requestKey: string }) => Promise<RemovePendingChangeResult>;

function renderPendingPanel(overrides: {
  pending?: PendingRenewalChangeView | undefined;
  currentPlan?: typeof proMonthly | undefined;
  subscriptionState?: "active" | "ending" | "grace" | "ended" | undefined;
  onSchedule?: ScheduleFn | undefined;
  onRemove?: RemoveFn | undefined;
  onChanged?: (() => void) | undefined;
}) {
  return renderWithUi(
    <PendingRenewalChangePanel
      currentPlan={overrides.currentPlan ?? proMonthly}
      localization={testLocalization}
      onChanged={overrides.onChanged}
      onRemove={
        overrides.onRemove ?? (() => Promise.resolve<RemovePendingChangeResult>({ status: "ok", removed: true }))
      }
      onSchedule={
        overrides.onSchedule ??
        (() => Promise.resolve<ScheduleRenewalChangeResult>({ status: "ok", pending: pendingStarter }))
      }
      pending={overrides.pending ?? pendingStarter}
      plans={testCatalogPlans}
      subscriptionState={overrides.subscriptionState ?? "active"}
    />,
  );
}

afterEach(cleanup);

test("renewalChangeOptions returns only lower plans or shorter intervals", () => {
  const fromPlusAnnual = renewalChangeOptions(
    { planKey: "plus", intervalMonths: 12, monthlyCredits: 750 },
    testCatalogPlans,
  );
  expect(fromPlusAnnual.map((item) => [item.planKey, item.intervalMonths])).toEqual([
    ["starter", 1],
    ["starter", 12],
    ["plus", 1],
    ["pro", 1],
  ]);
  const fromPlusMonthly = renewalChangeOptions(plusMonthly, testCatalogPlans, {
    planKey: "starter",
    intervalMonths: 1,
  });
  expect(fromPlusMonthly.map((item) => [item.planKey, item.intervalMonths])).toEqual([["starter", 12]]);
});

test("displays pending change with target plan, price, and effective date", () => {
  const formattedDate = formatDateTime(effectiveAt, testLocalization);
  renderPendingPanel({});
  expect(screen.getByRole("heading", { name: "Scheduled plan change" }).textContent).toBe("Scheduled plan change");
  expect(screen.getByRole("heading", { name: "Starter (Monthly)" }).textContent).toBe("Starter (Monthly)");
  expect(screen.getByText("$15.00 plus tax").textContent).toBe("$15.00 plus tax");
  expect(screen.getByText(formattedDate).textContent).toBe(formattedDate);
  expect(
    screen.getByText(`Current credits, access, and price remain unchanged until ${formattedDate}.`).textContent,
  ).toBe(`Current credits, access, and price remain unchanged until ${formattedDate}.`);
});

test("removes the pending change and calls onChanged", async () => {
  const onRemove = vi.fn<RemoveFn>(() => Promise.resolve({ status: "ok", removed: true }));
  const onChanged = vi.fn();
  renderPendingPanel({ onRemove, onChanged });
  fireEvent.click(screen.getByRole("button", { name: "Remove change" }));
  await waitFor(() => {
    expect(
      screen.getByText("Pending plan change removed. Your current plan will continue renewing.").textContent,
    ).toBe("Pending plan change removed. Your current plan will continue renewing.");
  });
  expect(onRemove).toHaveBeenCalledTimes(1);
  expect(onChanged).toHaveBeenCalledTimes(1);
});

test("replaces the pending change with another renewal option", async () => {
  const replaced: PendingRenewalChangeView = {
    ...pendingStarter,
    planKey: "plus",
    usdCents: 2900,
    monthlyCredits: 750,
  };
  const onSchedule = vi.fn<ScheduleFn>(() => Promise.resolve({ status: "ok", pending: replaced }));
  const onChanged = vi.fn();
  renderPendingPanel({ onSchedule, onChanged });
  fireEvent.click(screen.getByRole("button", { name: "Replace change" }));
  expect(screen.getByRole("heading", { name: "Choose a different change for renewal" }).textContent).toBe(
    "Choose a different change for renewal",
  );
  fireEvent.click(screen.getByRole("button", { name: "Switch to Plus (Monthly) at renewal" }));
  await waitFor(() => expect(onSchedule).toHaveBeenCalledTimes(1));
  expect(onSchedule.mock.calls[0]?.[0]).toMatchObject({ planKey: "plus", intervalMonths: 1 });
  expect(onChanged).toHaveBeenCalledTimes(1);
});

test("shows explicit notice when Dodo dropped a scheduled change after a failed renewal payment", () => {
  const dropped: PendingRenewalChangeView = { ...pendingStarter, status: "failed", droppedOnFailure: true };
  renderPendingPanel({ pending: dropped, currentPlan: plusMonthly, subscriptionState: "grace" });
  expect(screen.getByText("Scheduled change dropped after failed renewal payment").textContent).toBe(
    "Scheduled change dropped after failed renewal payment",
  );
  expect(
    screen.getByText(/Dodo dropped the scheduled change to Starter \(Monthly\) and is retrying your current plan/u)
      .textContent,
  ).toContain("Lectern will schedule the change again for the following renewal after payment succeeds.");
  expect(screen.queryByRole("button", { name: "Replace change" })).toBeNull();
  expect(screen.getByRole("button", { name: "Remove change" }).textContent).toBe("Remove change");
});
