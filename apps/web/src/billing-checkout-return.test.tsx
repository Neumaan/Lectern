// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { z } from "zod";
import { rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const CHECKOUT_ORDER_ID_STORAGE_KEY = "billing.checkoutOrderId";

const harness = setupPageHarness(
  async () => (await import("./billing-checkout-return.tsx")).BillingCheckoutReturnPage,
);

const orderId = "0199f0c0-0000-4000-8000-000000000501";
const orderStatusRequestSchema = z.object({ json: z.object({ orderId: z.string() }) });

afterEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

async function handleReturnRequest(
  request: Request,
  confirmed: boolean,
  sentOrderIds: string[],
  claimedOrderIds: string[],
) {
  const id = orderStatusRequestSchema.parse(await request.json()).json.orderId;
  if (request.url.endsWith("/billing/claimFirstCreation")) {
    claimedOrderIds.push(id);
    return rpcJson({ claimed: false });
  }
  sentOrderIds.push(id);
  return rpcJson({
    orderId,
    status: confirmed ? "confirmed" : "pending",
    kind: "plan",
    planKey: "starter",
    intervalMonths: 1,
  });
}

test("strips Dodo query parameters immediately on mount, ignores them, and shows pending then confirmed", async () => {
  window.history.replaceState(
    null,
    "",
    "/app/billing/checkout/return?status=succeeded&payment_id=pay_spoof&email=secret-buyer@example.com#frag",
  );
  window.sessionStorage.setItem(CHECKOUT_ORDER_ID_STORAGE_KEY, orderId);
  const sentOrderIds: string[] = [];
  const claimedOrderIds: string[] = [];
  let confirmed = false;
  harness.respondWith((request) => handleReturnRequest(request, confirmed, sentOrderIds, claimedOrderIds));

  const Page = harness.state.page;
  render(<Page />);
  expect(window.location.pathname).toBe("/app/billing/checkout/return");
  expect(window.location.search).toBe("");
  expect(window.location.hash).toBe("");

  await screen.findByText("Confirming your payment");
  const status = screen.getByRole("status");
  expect(status.textContent).toContain("Confirming your payment");
  expect(document.body.textContent).not.toContain("secret-buyer@example.com");
  expect(document.body.textContent).not.toContain("pay_spoof");
  expect(sentOrderIds).toEqual([orderId]);

  confirmed = true;
  fireEvent.click(screen.getByRole("button", { name: "Check again" }));
  await screen.findByText("Payment confirmed");
  expect(screen.getByRole("status").textContent).toContain("Your starter plan is active.");
  expect(screen.getByRole("link", { name: "Back to billing" }).getAttribute("href")).toBe("/app/billing");
  expect(sentOrderIds).toEqual([orderId, orderId]);
  expect(claimedOrderIds).toEqual([orderId]);
});

test("shows failed state with no-charge notice and link back to billing", async () => {
  window.sessionStorage.setItem(CHECKOUT_ORDER_ID_STORAGE_KEY, orderId);
  harness.respondWith(() =>
    rpcJson({
      orderId,
      status: "failed",
      kind: "plan",
      planKey: "starter",
      intervalMonths: 12,
    }),
  );

  const Page = harness.state.page;
  render(<Page />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Payment not completed");
  expect(alert.textContent).toContain("nothing was charged");
  expect(screen.getByRole("link", { name: "Back to billing" }).getAttribute("href")).toBe("/app/billing");
});

test("shows not-found state without calling the API when no valid order ID is stored", async () => {
  window.history.replaceState(
    null,
    "",
    `/app/billing/checkout/return?order_id=${orderId}&email=spoof@example.com&status=succeeded`,
  );
  let called = false;
  harness.respondWith(() => {
    called = true;
    return rpcJson({});
  });

  const Page = harness.state.page;
  render(<Page />);
  expect(window.location.search).toBe("");
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Order not found");
  expect(document.body.textContent).not.toContain("spoof@example.com");
  expect(screen.getByRole("link", { name: "Back to billing" }).getAttribute("href")).toBe("/app/billing");
  expect(called).toBe(false);
});

test("maps 404 NOT_FOUND from the API to the not-found state", async () => {
  window.sessionStorage.setItem(CHECKOUT_ORDER_ID_STORAGE_KEY, orderId);
  harness.respondWith(() =>
    rpcJson(
      {
        defined: true,
        code: "NOT_FOUND",
        status: 404,
        message: "The requested record was not found.",
        data: { code: "NOT_FOUND", message: "The requested record was not found.", requestId: "req-404" },
      },
      404,
    ),
  );

  const Page = harness.state.page;
  render(<Page />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("Order not found");
  expect(screen.getByRole("link", { name: "Back to billing" }).getAttribute("href")).toBe("/app/billing");
});

test("shows retryable error state on transient failures and links expired sessions to billing sign-in", async () => {
  window.sessionStorage.setItem(CHECKOUT_ORDER_ID_STORAGE_KEY, orderId);
  let unauthorized = false;
  harness.respondWith(() =>
    unauthorized ? rpcJson({ code: "UNAUTHORIZED", message: "Authentication required." }, 401) : rpcJson({}, 500),
  );

  const Page = harness.state.page;
  render(<Page />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("We couldn't check your checkout status. Try again.");
  unauthorized = true;
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  const link = await screen.findByRole("link", { name: "Sign in again" });
  expect(link.getAttribute("href")).toBe("/sign-in#billing");
});
