// @vitest-environment jsdom
import { defaultCheckoutPolling, defaultPublicContent } from "@acme/config";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createTestFetch, routePath, rpcJson } from "./tests/page-helpers.ts";
import type * as NoticeModule from "./pending-payment-notice.tsx";
import type * as ClientModule from "./workspace-client.ts";

let PaymentSupportLink: typeof NoticeModule.PaymentSupportLink;
let PendingPaymentNotice: typeof NoticeModule.PendingPaymentNotice;
let usePendingOrder: typeof NoticeModule.usePendingOrder;
let billingCreditsQueryKey: typeof ClientModule.billingCreditsQueryKey;
let billingOverviewQueryKey: typeof ClientModule.billingOverviewQueryKey;
let workspaceClient: typeof ClientModule.workspaceClient;

const copy = defaultPublicContent.copy;
const orderId = "0199f0c0-0000-7000-8000-000000000701";
const fetchHarness = createTestFetch();

beforeAll(async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "https://marketing.example.test");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SIGN_IN_HANDOFF_DEADLINE_MS__", 5_000);
  fetchHarness.install();
  ({ PaymentSupportLink, PendingPaymentNotice, usePendingOrder } = await import("./pending-payment-notice.tsx"));
  ({ billingCreditsQueryKey, billingOverviewQueryKey, workspaceClient } = await import("./workspace-client.ts"));
}, 30_000);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  workspaceClient.queryClient.clear();
  fetchHarness.reset();
});

afterAll(() => {
  fetchHarness.restore();
  vi.unstubAllGlobals();
});

test("renders nothing when there is no pending payment or payment is already settled", () => {
  const absent = render(<PendingPaymentNotice copy={copy} pendingPayment={undefined} />);
  expect(absent.container.innerHTML).toBe("");
  absent.unmount();

  const confirmed = render(
    <PendingPaymentNotice copy={copy} pendingPayment={{ orderId, status: "confirmed", kind: "plan" }} />,
  );
  expect(confirmed.container.innerHTML).toBe("");
});

test("shows pending alert with billing, checkout continuation and support links", async () => {
  fetchHarness.respondWith((input, init) => {
    const request = new Request(input, init);
    if (routePath(request).endsWith("/billing/orderStatus")) {
      return rpcJson({
        orderId,
        status: "pending",
        kind: "plan",
        checkoutUrl: "https://checkout.example.test/session/abc",
      });
    }
    return new Response(null, { status: 404 });
  });

  render(
    <PendingPaymentNotice
      copy={copy}
      pendingPayment={{ orderId, status: "pending", kind: "plan" }}
      polling={{ ...defaultCheckoutPolling, stopAfterMs: 0 }}
    />,
  );

  expect(screen.getByRole("status").textContent).toContain(copy.billingCheckoutReturnPendingHeading);
  expect(screen.getByRole("link", { name: copy.billingCheckoutReturnBackLabel }).getAttribute("href")).toBe(
    "/app/billing",
  );
  expect(screen.getByRole("link", { name: copy.billingPaymentSupportLabel }).getAttribute("href")).toBe(
    "https://marketing.example.test/contact",
  );
  const continueLink = await screen.findByRole("link", { name: copy.billingContinueCheckoutLabel });
  expect(continueLink.getAttribute("href")).toBe("https://checkout.example.test/session/abc");
});

test("hides notice and invalidates billing caches once order status settles", async () => {
  let status: "pending" | "confirmed" = "pending";
  const invalidateSpy = vi.spyOn(workspaceClient.queryClient, "invalidateQueries");
  fetchHarness.respondWith(() => rpcJson({ orderId, status, kind: "plan" }));

  render(
    <PendingPaymentNotice
      copy={copy}
      pendingPayment={{ orderId, status: "pending", kind: "plan" }}
      polling={{ ...defaultCheckoutPolling, stopAfterMs: 0 }}
    />,
  );

  await waitFor(() => {
    expect(
      screen
        .getByRole("button", { name: copy.billingCheckoutReturnCheckAgainLabel })
        .getAttribute("aria-disabled"),
    ).toBe("false");
  });

  status = "confirmed";
  fireEvent.click(screen.getByRole("button", { name: copy.billingCheckoutReturnCheckAgainLabel }));

  await waitFor(() => {
    expect(screen.queryByRole("status")).toBeNull();
  });
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: billingOverviewQueryKey });
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: billingCreditsQueryKey });
  invalidateSpy.mockRestore();
});

test("usePendingOrder polls until stopAfterMs and stops scheduling further checks", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  let calls = 0;
  fetchHarness.respondWith(() => {
    calls += 1;
    return rpcJson({ orderId, status: "pending", kind: "plan" });
  });
  const polling = { initialDelayMs: 1_000, delayMultiplier: 2, maxDelayMs: 5_000, stopAfterMs: 3_500 };
  renderHook(() => usePendingOrder(orderId, polling, Date.now));
  await act(() => vi.advanceTimersByTimeAsync(0));
  expect(calls).toBe(1);
  await act(() => vi.advanceTimersByTimeAsync(1_000));
  expect(calls).toBe(2);
  await act(() => vi.advanceTimersByTimeAsync(2_000));
  expect(calls).toBe(3);
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(calls).toBe(3);
});

test("PaymentSupportLink falls back to window origin when public site origin is empty", () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "");
  render(<PaymentSupportLink copy={copy} />);
  expect(screen.getByRole("link", { name: copy.billingPaymentSupportLabel }).getAttribute("href")).toBe(
    new URL("/contact", window.location.origin).href,
  );
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "https://marketing.example.test");
});
