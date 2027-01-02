// @vitest-environment jsdom
import { BILLING_SIGN_IN_PATH, defaultPublicContent } from "@acme/config";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { renderWithUi } from "./billing-change-test-helpers.tsx";
import type { BillingProblemAlert as BillingProblemAlertComponent } from "./billing-problem-alert.tsx";

let BillingProblemAlert: typeof BillingProblemAlertComponent;
beforeAll(async () => {
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1");
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1");
  ({ BillingProblemAlert } = await import("./billing-problem-alert.tsx"));
});

const copy = defaultPublicContent.copy;
const refusalCopy = {
  period_ended: "billingCancelPeriodEndedMessage",
} as const;

afterEach(cleanup);

function renderAlert(overrides: Partial<Parameters<typeof BillingProblemAlertComponent<"period_ended">>[0]> = {}) {
  const onRetry = overrides.onRetry ?? vi.fn();
  const result = renderWithUi(
    <BillingProblemAlert
      copy={copy}
      error={null}
      fallbackMessage="Fallback failed"
      onRetry={onRetry}
      refusal={undefined}
      refusalCopy={refusalCopy}
      {...overrides}
    />,
  );
  return { ...result, onRetry };
}

test("renders nothing when error is null and refusal is undefined", () => {
  const { container } = renderAlert();
  expect(container.textContent).toBe("");
});

test("renders refusal alert and moves focus to its container", () => {
  renderAlert({ refusal: "period_ended" });
  const alert = screen.getByRole("alert");
  expect(alert.textContent).toBe(copy.billingCancelPeriodEndedMessage);
  expect(document.activeElement).toBe(alert.parentElement);
});

test("renders fallback alert with retry action for a generic error", () => {
  const { onRetry } = renderAlert({ error: new Error("boom"), fallbackMessage: "We couldn't update billing." });
  expect(screen.getByRole("alert").textContent).toBe("We couldn't update billing.");
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});

test("renders session expired alert linking back to billing sign-in", () => {
  renderAlert({ error: Object.assign(new Error("Unauthorized"), { status: 401 }) });
  expect(screen.getByRole("alert").textContent).toContain(copy.sessionExpiredHeading);
  expect(screen.getByRole("link", { name: copy.signInAgainLabel }).getAttribute("href")).toBe(
    BILLING_SIGN_IN_PATH,
  );
});

test("renders rate-limited alert with retry button", () => {
  const { onRetry } = renderAlert({ error: Object.assign(new Error("Slow down"), { status: 429 }) });
  expect(screen.getByRole("alert").textContent).toContain(copy.rateLimitedHeading);
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});
