// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import type { FormSaveState } from "./form-helpers.tsx";
import { expectRateLimitedAlert, expectSessionExpiredAlert, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(() => import("./form-helpers.tsx"));
const copy = defaultPublicContent.copy;

function renderOutcome(saveState: FormSaveState) {
  const { SaveOutcomeAlert } = harness.state.page;
  const retries: string[] = [];
  const view = render(
    <SaveOutcomeAlert
      copy={copy}
      onRetry={() => retries.push("retry")}
      savedMessage="Name saved"
      saveState={saveState}
    />,
  );
  return { retries, view };
}

test("shows nothing while the form is idle", () => {
  const { view } = renderOutcome({ kind: "idle" });
  expect(view.container.innerHTML).toBe("");
});

test("announces a successful save with the given message", () => {
  renderOutcome({ kind: "saved" });
  expect(screen.getByRole("status").textContent).toBe("Name saved");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("shows a client-side validation message without a retry action", () => {
  renderOutcome({ kind: "validation", message: "Enter a display name." });
  expect(screen.getByRole("alert").textContent).toBe("Enter a display name.");
  expect(screen.queryByRole("button")).toBeNull();
});

test("shows the fallback message for a failed save and retries on request", () => {
  const { retries } = renderOutcome({ kind: "failed", error: new Error("socket hang up"), message: "Try again." });
  expect(screen.getByRole("alert").textContent).toBe("Try again.");
  expect(screen.queryByText("socket hang up")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  expect(retries).toEqual(["retry"]);
});

test("turns an expired session or a rate limit into its recovery notice", () => {
  const expired = renderOutcome({ kind: "failed", error: { status: 401 }, message: "Try again." });
  expectSessionExpiredAlert(screen.getByRole("alert"));
  expired.view.unmount();
  const limited = renderOutcome({ kind: "failed", error: { status: 429 }, message: "Try again." });
  expectRateLimitedAlert(screen.getByRole("alert"));
  fireEvent.click(screen.getByRole("button", { name: copy.retryLabel }));
  expect(limited.retries).toEqual(["retry"]);
});

function renderFooter(errorMessage: string | null, overLimit: boolean) {
  const { CountedFieldFooter } = harness.state.page;
  return render(
    <CountedFieldFooter
      countId="bio-count"
      counterText="12 / 10"
      errorId="bio-error"
      errorMessage={errorMessage}
      overLimit={overLimit}
    />,
  ).container;
}

test("shows the live counter and, only when given, the field error", () => {
  const within = renderFooter(null, false);
  const counter = within.querySelector("#bio-count");
  expect([counter?.textContent, counter?.getAttribute("aria-live"), counter?.className]).toEqual([
    "12 / 10",
    "polite",
    "shrink-0 text-muted-foreground",
  ]);
  expect(within.querySelector("#bio-error")).toBeNull();
  const over = renderFooter("Bio must be 10 characters or fewer.", true);
  expect(over.querySelector("#bio-error")?.textContent).toBe("Bio must be 10 characters or fewer.");
  expect(over.querySelector("#bio-count")?.className).toBe("shrink-0 text-destructive");
});
