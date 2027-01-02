// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import {
  createCursorPaginationResponder,
  expectColumnHeaderScopes,
  expectExpiredSessionBillingLink,
  expectRetryableLoadAndEmpty,
} from "./tests/billing-page-helpers.tsx";
import { rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(async () => (await import("./billing-invoices-page.tsx")).BillingInvoicesPage);

const emptyPayload = { entries: [] };

const mixedPayload = {
  entries: [
    {
      id: "pay_plan_1",
      date: "2026-12-01T09:30:00.000Z",
      item: { kind: "plan", key: "starter", intervalMonths: 12 },
      totalCents: 14_400,
      taxCents: 0,
      currency: "USD",
      status: "paid",
      canDownloadInvoice: true,
    },
    {
      id: "pay_pack_partial",
      date: "2026-11-20T09:30:00.000Z",
      item: { kind: "pack", key: "small" },
      totalCents: 600,
      taxCents: 0,
      currency: "USD",
      status: "partially_refunded",
      refundStatus: "partial",
      canDownloadInvoice: true,
    },
    {
      id: "pay_pack_full",
      date: "2026-11-10T09:30:00.000Z",
      item: { kind: "pack", key: "medium" },
      totalCents: 1_200,
      taxCents: null,
      currency: "USD",
      status: "refunded",
      refundStatus: "full",
      canDownloadInvoice: true,
    },
    {
      id: "pay_failed_1",
      date: "2026-11-01T09:30:00.000Z",
      item: { kind: "plan", key: "starter", intervalMonths: 1 },
      totalCents: 1_500,
      taxCents: null,
      currency: "USD",
      status: "failed",
      canDownloadInvoice: false,
    },
  ],
};

const page1 = {
  entries: [
    {
      id: "pay_page_1",
      date: "2026-12-02T09:30:00.000Z",
      item: { kind: "plan", key: "pro", intervalMonths: 1 },
      totalCents: 2_900,
      taxCents: 0,
      currency: "USD",
      status: "paid",
      canDownloadInvoice: true,
    },
  ],
  next: "pay_page_1",
};

const page2 = {
  entries: [
    {
      id: "pay_page_2",
      date: "2026-11-02T09:30:00.000Z",
      item: { kind: "pack", key: "large" },
      totalCents: 4_500,
      taxCents: 0,
      currency: "USD",
      status: "refunded",
      refundStatus: "full",
      canDownloadInvoice: true,
    },
  ],
};

test("announces loading, retryable error, and empty invoices state", async () => {
  await expectRetryableLoadAndEmpty({
    Page: harness.state.page,
    respondWith: (handler) => harness.respondWith(handler),
    makeHandler: (shouldSucceed) => () => (shouldSucceed() ? rpcJson(emptyPayload) : rpcJson({}, 500)),
    errorText: "We couldn't load your invoices.",
    emptyText: "No payments or refunds have been recorded yet.",
  });
  expect(screen.getByText("No payments or refunds have been recorded yet.").tagName).toBe("OUTPUT");
});

test("an expired session links back to billing sign-in", async () => {
  await expectExpiredSessionBillingLink(harness.state.page, (handler) => harness.respondWith(handler));
  expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe("/sign-in#billing");
});

test("renders payments and refunds with internal-only PDF download links and no Dodo URL", async () => {
  harness.respondWith(() => rpcJson(mixedPayload));
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByRole("heading", { name: "Invoices", level: 1 });

  const table = await screen.findByRole("table", { name: "Payments and refunds" });
  expectColumnHeaderScopes(table, 5);
  for (const text of [
    "starter plan (Annual)",
    "$144.00",
    "Paid",
    "Partially refunded",
    "Refunded",
    "Failed",
    "Unavailable",
  ]) {
    expect(within(table).getByText(text).textContent).toBe(text);
  }
  const downloadLinks = within(table).getAllByRole("link", { name: /Download PDF invoice for/u });
  expect(downloadLinks.map((link) => link.getAttribute("href"))).toEqual([
    "/private/billing/invoices/pay_plan_1/pdf",
    "/private/billing/invoices/pay_pack_partial/pdf",
    "/private/billing/invoices/pay_pack_full/pdf",
  ]);
  expect(document.body.innerHTML.toLowerCase()).not.toContain("dodo");
  expect(screen.getByRole("link", { name: "Back to billing" }).getAttribute("href")).toBe("/app/billing");
});

test("loads additional invoice pages with Load more pagination", async () => {
  const cursors = createCursorPaginationResponder({
    respondWith: (handler) => harness.respondWith(handler),
    firstPage: page1,
    secondPage: page2,
  });
  const Page = harness.state.page;
  render(<Page />);
  await screen.findByText("pro plan (Monthly)");

  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  await screen.findByText("large credit pack");
  expect(cursors).toEqual([undefined, "pay_page_1"]);
  expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  expect(screen.getByText("$29.00").textContent).toBe("$29.00");
  expect(screen.getByText("$45.00").textContent).toBe("$45.00");
});
