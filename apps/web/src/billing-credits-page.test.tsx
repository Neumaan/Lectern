// @vitest-environment jsdom
import { mergePublicContent } from "@acme/config";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import {
  createCursorPaginationResponder,
  expectColumnHeaderScopes,
  expectExpiredSessionBillingLink,
  expectRetryableLoadAndEmpty,
  makeStarterSubscription,
  smallCreditPack,
} from "./tests/billing-page-helpers.tsx";
import { rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./billing-credits-page.tsx")).BillingCreditsPage);

const emptyPayload = { available: 0, held: 0, checking: [], batches: [], history: { entries: [] } };
const emptyOverview = { salesOpen: true, plans: [], packs: [] };
const checkingItem = { credits: 10, until: "2026-12-02T09:30:00.000Z" };
const checkingMessage = "10 credits are reserved while provider cost is checked until Dec 2, 2026, 9:30 AM.";

const walletPayload = {
  available: 750,
  held: 50,
  checking: [checkingItem],
  batches: [
    {
      source: "plan",
      credits: 300,
      remaining: 250,
      startsAt: "2026-12-01T09:30:00.000Z",
      expiresAt: "2027-01-01T09:30:00.000Z",
      frozen: false,
    },
    {
      source: "pack",
      credits: 500,
      remaining: 500,
      startsAt: "2026-12-01T09:30:00.000Z",
      expiresAt: "2027-12-01T09:30:00.000Z",
      frozen: true,
    },
  ],
  history: {
    entries: [
      {
        id: "0199f0c0-0000-7000-8000-000000000003",
        kind: "charge",
        amount: -40,
        at: "2026-12-01T10:00:00.000Z",
        batch: { source: "plan", expiresAt: "2027-01-01T09:30:00.000Z" },
        action: { key: "deck-1", estimate: 40, charge: 40 },
      },
      {
        id: "0199f0c0-0000-7000-8000-000000000002",
        kind: "hold",
        amount: -50,
        at: "2026-12-01T09:45:00.000Z",
        batch: { source: "pack", expiresAt: "2027-12-01T09:30:00.000Z" },
        action: { key: "deck-2", estimate: 40 },
      },
    ],
  },
};

const page1 = {
  ...emptyPayload,
  available: 100,
  history: {
    entries: [
      {
        id: "0199f0c0-0000-7000-8000-000000000010",
        kind: "charge",
        amount: -25,
        at: "2026-12-01T10:00:00.000Z",
        batch: { source: "plan", expiresAt: "2027-01-01T09:30:00.000Z" },
        action: { key: "deck-a", estimate: 30, charge: 25 },
      },
    ],
    next: "0199f0c0-0000-7000-8000-000000000010",
  },
};

const page2 = {
  ...emptyPayload,
  available: 100,
  history: {
    entries: [
      {
        id: "0199f0c0-0000-7000-8000-000000000001",
        kind: "grant",
        amount: 125,
        at: "2026-12-01T09:00:00.000Z",
        reason: "Initial credit grant",
        batch: { source: "correction", expiresAt: "2027-01-01T09:30:00.000Z" },
      },
    ],
  },
};

const respondWithCredits = (creditsBody: unknown, overviewBody: unknown = emptyOverview) =>
  harness.respondWith((request) =>
    request.url.endsWith("/billing/overview") ? rpcJson(overviewBody) : rpcJson(creditsBody),
  );

test("announces loading, retryable error, and empty credit state", async () => {
  await expectRetryableLoadAndEmpty({
    Page: harness.state.page,
    respondWith: (handler) => harness.respondWith(handler),
    makeHandler: (shouldSucceed) => (request) => {
      if (request.url.endsWith("/billing/overview")) return rpcJson(emptyOverview);
      return shouldSucceed() ? rpcJson(emptyPayload) : rpcJson({}, 500);
    },
    errorText: "We couldn't load your credits.",
    emptyText: "No credit movements have been recorded yet.",
  });
  expect(screen.getByText("No credit movements have been recorded yet.").tagName).toBe("OUTPUT");
});

test("an expired session links back to billing sign-in", async () => {
  await expectExpiredSessionBillingLink(harness.state.page, (handler) => harness.respondWith(handler));
  const signInLink = screen.getByRole("link", { name: "Sign in again" });
  expect(signInLink.getAttribute("href")).toBe("/sign-in#billing");
});

test("shows available and reserved credits, batches with expiry, checking reservations, and AI action Estimate and charge", async () => {
  const content = mergePublicContent({
    copy: { billingCreditsHeading: "Credit wallet", billingCreditsSourcePackLabel: "Top-up pack" },
  });
  harness.respondWith(
    (request) => (request.url.endsWith("/billing/overview") ? rpcJson(emptyOverview) : rpcJson(walletPayload)),
    content,
  );
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByRole("heading", { name: "Credit wallet", level: 1 });
  expect([screen.getByText("750").textContent, screen.getByText("50").textContent]).toEqual(["750", "50"]);
  expect(screen.getByRole("status").textContent).toBe(checkingMessage);
  expect(screen.getByText("Reserved credits").textContent).toBe("Reserved credits");

  const batchesTable = screen.getByRole("table", { name: "Credit batches" });
  expectColumnHeaderScopes(batchesTable, 4);
  expect(within(batchesTable).getByText("250 of 300").textContent).toBe("250 of 300");
  expect(within(batchesTable).getByText("Top-up pack").textContent).toBe("Top-up pack");
  expect(within(batchesTable).getByText("Frozen").textContent).toBe("Frozen");

  const historyTable = screen.getByRole("table", { name: "Credit history" });
  expect(within(historyTable).getByText("Estimate: 40, final charge: 40").textContent).toBe(
    "Estimate: 40, final charge: 40",
  );
  expect(within(historyTable).getByText("Estimate: 40, final charge pending").textContent).toBe(
    "Estimate: 40, final charge pending",
  );
  expect(screen.getByRole("link", { name: "Back to billing" }).getAttribute("href")).toBe("/app/billing");
});

test("pages through ledger history with keyboard-accessible Previous and Next controls", async () => {
  const cursors = createCursorPaginationResponder({
    respondWith: (handler) => harness.respondWith(handler),
    overview: emptyOverview,
    firstPage: page1,
    secondPage: page2,
  });
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByText("Estimate: 30, final charge: 25");

  const next = screen.getByRole("button", { name: "Go to next page" });
  const prev = screen.getByRole("button", { name: "Go to previous page" });
  expect([prev.getAttribute("aria-disabled"), next.getAttribute("aria-disabled")]).toEqual(["true", "false"]);
  fireEvent.click(next);
  await screen.findByText("Initial credit grant");
  expect(cursors).toEqual([undefined, "0199f0c0-0000-7000-8000-000000000010"]);
  expect(screen.getByRole("button", { name: "Go to next page" }).getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Go to previous page" }));
  await screen.findByText("Estimate: 30, final charge: 25");
});

test("shows ended-access alert with kept actions when paid access has ended", async () => {
  const subscription = makeStarterSubscription({
    state: "ended",
    paidAccess: false,
    renewalStatus: "cancelled",
    keptActions: ["view", "delete"],
  });
  respondWithCredits({ ...emptyPayload, available: 120, subscription });
  const Page = harness.state.page;
  render(<Page />);
  const heading = await screen.findByText("Paid access has ended");
  const status = heading.closest("[role='status']");
  expect(status?.textContent).toContain("Your remaining credits cannot be used without paid access.");
  expect(status?.textContent).toContain("view decks, delete decks");
});

test("shows credit packs on the credits page", async () => {
  const subscription = makeStarterSubscription();
  respondWithCredits({ ...emptyPayload, subscription }, { salesOpen: true, plans: [], packs: [smallCreditPack] });
  const Page = harness.state.page;
  render(<Page />);
  expect((await screen.findByRole("button", { name: "Buy 100 credits" })).textContent).toBe("Buy 100 credits");
});

test("renders multiple checking reservations with identical amount and deadline without duplicate keys", async () => {
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    respondWithCredits({ ...emptyPayload, available: 90, held: 20, checking: [checkingItem, checkingItem] });
    const Page = harness.state.page;
    render(<Page />);
    const statuses = await screen.findAllByText(checkingMessage);
    expect(statuses).toHaveLength(2);
    expect(errorSpy).not.toHaveBeenCalled();
  } finally {
    errorSpy.mockRestore();
  }
});
