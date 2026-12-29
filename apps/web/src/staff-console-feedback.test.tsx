// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { ReverifySecondFactor } from "./staff-console-feedback.tsx";
import {
  expectRateLimitedAlert,
  expectSessionExpiredAlert,
  setupPageHarness,
  submitField,
} from "./tests/page-helpers.ts";

const harness = setupPageHarness(() => import("./staff-console-feedback.tsx"));
const content = defaultPublicContent;
const { copy, signIn } = content;

function renderPrompt(onReverify: ReverifySecondFactor | undefined, requestId: string | undefined) {
  const { ReverificationPrompt } = harness.state.page;
  const onRetry = vi.fn<() => void>();
  const onCancel = vi.fn<() => void>();
  render(
    <ReverificationPrompt
      body="Verify to go on."
      busy={false}
      content={content}
      onCancel={onCancel}
      onRetry={onRetry}
      onReverify={onReverify}
      requestId={requestId}
    />,
  );
  return { onRetry, onCancel };
}

const submitCode = (code: string) => submitField(signIn.authenticatorCodeLabel, code);

function codeValue() {
  const input = screen.getByLabelText(signIn.authenticatorCodeLabel);
  return input instanceof HTMLInputElement ? input.value : undefined;
}

test("feedback alert renders nothing without feedback and shows title, body, and reference otherwise", () => {
  const { ActionFeedbackAlert } = harness.state.page;
  const reload = vi.fn<() => void>();
  const { container, rerender } = render(
    <ActionFeedbackAlert copy={copy} feedback={undefined} onReloadAfterConflict={reload} />,
  );
  expect(container.childElementCount).toBe(0);
  const feedback = {
    variant: "warning",
    title: "Delivery queued",
    body: "Replayed.",
    requestId: "req-w-1",
  } as const;
  rerender(<ActionFeedbackAlert copy={copy} feedback={feedback} onReloadAfterConflict={reload} />);
  const alert = screen.getByRole("status");
  expect(alert.textContent).toContain("Delivery queued");
  expect(alert.textContent).toContain("Replayed.");
  expect(alert.textContent).toContain(`${copy.referenceLabel}: req-w-1`);
  expect(reload).not.toHaveBeenCalled();
});

test("conflict feedback explains the race and reloads history on demand", () => {
  const { ActionFeedbackAlert } = harness.state.page;
  const reload = vi.fn<() => void>();
  render(
    <ActionFeedbackAlert
      copy={copy}
      feedback={{ variant: "conflict", requestId: "req-c-2" }}
      onReloadAfterConflict={reload}
    />,
  );
  const alert = screen.getByRole("status");
  expect(alert.textContent).toContain(copy.staffConsoleConflictHeading);
  expect(alert.textContent).toContain(copy.staffConsoleConflictBody);
  fireEvent.click(screen.getByRole("button", { name: copy.staffConsoleReloadHistoryAction }));
  expect(reload).toHaveBeenCalledTimes(1);
});

test("rate-limited feedback retries the action and signed-out feedback links to sign-in", () => {
  const { ActionFeedbackAlert } = harness.state.page;
  const retry = vi.fn(() => Promise.resolve());
  const reload = vi.fn<() => void>();
  const rateLimited = { variant: "rate-limited", requestId: "req-r-3", retry } as const;
  const { rerender } = render(
    <ActionFeedbackAlert copy={copy} feedback={rateLimited} onReloadAfterConflict={reload} />,
  );
  expectRateLimitedAlert(screen.getByRole("alert"));
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  expect(retry).toHaveBeenCalledTimes(1);
  rerender(
    <ActionFeedbackAlert copy={copy} feedback={{ variant: "signed-out" }} onReloadAfterConflict={reload} />,
  );
  expectSessionExpiredAlert(screen.getByRole("alert"));
});

test("reverification without an authenticator offers sign-in, retry, and cancel", () => {
  const { onRetry, onCancel } = renderPrompt(undefined, undefined);
  const alert = screen.getByRole("status");
  expect(alert.textContent).toContain("Verify to go on.");
  expect(alert.textContent).not.toContain(copy.referenceLabel);
  expect(screen.getByRole("link", { name: copy.signInAgainLabel }).getAttribute("href")).toBe("/sign-in");
  expect(screen.queryByLabelText(signIn.authenticatorCodeLabel)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  fireEvent.click(screen.getByRole("button", { name: copy.staffConsoleCancelAction }));
  expect([onRetry.mock.calls.length, onCancel.mock.calls.length]).toEqual([1, 1]);
});

test("reverification explains rate-limited and unavailable outcomes without retrying", async () => {
  const outcomes = [{ kind: "rate-limited" }, { kind: "unavailable" }] as const;
  const codes: string[] = [];
  const onReverify: ReverifySecondFactor = (code) => {
    codes.push(code);
    return Promise.resolve(outcomes[codes.length - 1] ?? { kind: "incorrect" });
  };
  const { onRetry } = renderPrompt(onReverify, "req-fb-1");
  expect(screen.getByRole("status").textContent).toContain(`${copy.referenceLabel}: req-fb-1`);
  await submitCode("111111");
  await screen.findByText(copy.rateLimitedBody);
  await submitCode("222222");
  await screen.findByText(signIn.unavailableBody);
  expect(screen.queryByText(copy.rateLimitedBody)).toBeNull();
  expect([codes, onRetry.mock.calls.length]).toEqual([["111111", "222222"], 0]);
});

test("verified reverification trims the code, clears the field, and retries the action", async () => {
  const codes: string[] = [];
  const { onRetry, onCancel } = renderPrompt((code) => {
    codes.push(code);
    return Promise.resolve({ kind: "verified" });
  }, "req-fb-2");
  const input = screen.getByLabelText(signIn.authenticatorCodeLabel);
  expect([input.getAttribute("autocomplete"), input.getAttribute("inputmode")]).toEqual([
    "one-time-code",
    "numeric",
  ]);
  await submitCode(" 654321 ");
  await waitFor(() => expect(onRetry).toHaveBeenCalledTimes(1));
  expect([codes, codeValue()]).toEqual([["654321"], ""]);
  fireEvent.click(screen.getByRole("button", { name: copy.staffConsoleCancelAction }));
  expect(onCancel).toHaveBeenCalledTimes(1);
});
