import { defaultLocalization } from "@acme/config";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { expect, type Mock } from "vitest";
import { renderWithUi } from "../billing-change-test-helpers.tsx";

export function upgradePanelProps<
  TSub extends {
    state: "active" | "ending" | "grace" | "ended";
    planKey: string;
    intervalMonths: number;
    monthlyCredits: number;
  },
  TOption,
  TPreview,
  TConfirm,
>(
  base: { subscription: TSub; option: TOption },
  overrides: {
    state?: TSub["state"] | undefined;
    salesOpen?: boolean | undefined;
    onPreview: TPreview;
    onConfirm: TConfirm;
    onRedirect?: ((url: string) => void) | undefined;
  },
) {
  return {
    localization: defaultLocalization,
    onConfirm: overrides.onConfirm,
    onPreview: overrides.onPreview,
    onRedirect: overrides.onRedirect,
    options: [base.option],
    salesOpen: overrides.salesOpen ?? true,
    subscription: { ...base.subscription, state: overrides.state ?? "active" },
  };
}

export async function openUpgradeReview(buttonName: string, expectedHeading: string) {
  fireEvent.click(screen.getByRole("button", { name: buttonName }));
  await waitFor(() => {
    expect(screen.getByRole("heading", { name: expectedHeading }).textContent).toBe(expectedHeading);
  });
}

export async function confirmAndExpectCredits(expectedCredits: string) {
  fireEvent.click(screen.getByRole("button", { name: "Confirm upgrade" }));
  const expected = `You now have ${expectedCredits} credits available.`;
  await waitFor(() => {
    expect(screen.getByText(/You now have \d+ credits available/u).textContent).toContain(expected);
  });
}

export function expectTextsPresent(texts: readonly string[]) {
  for (const text of texts) {
    expect(screen.getByText(text).textContent).toBe(text);
  }
  expect(screen.getByText(/Unused credits are nonrefundable/u).textContent).toContain(
    "Unused credits are nonrefundable",
  );
}

type PaymentFailedFlowOptions = {
  panel: ReactElement;
  buttonName: string;
  failureMessage: string;
  actionUrl: string;
  onConfirm: Mock;
  onRedirect: Mock;
};

export async function assertPaymentFailedThenActionRequired(options: PaymentFailedFlowOptions) {
  options.onConfirm
    .mockResolvedValueOnce({ status: "refused", reason: "payment_failed" })
    .mockResolvedValueOnce({ status: "action_required", url: options.actionUrl });

  renderWithUi(options.panel);
  fireEvent.click(screen.getByRole("button", { name: options.buttonName }));
  await waitFor(() => {
    expect(screen.getByRole("button", { name: "Confirm upgrade" }).textContent).toBe("Confirm upgrade");
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirm upgrade" }));
  await waitFor(() => {
    expect(screen.getByText(options.failureMessage).textContent).toBe(options.failureMessage);
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirm upgrade" }));
  await waitFor(() => {
    expect(options.onRedirect).toHaveBeenCalledWith(options.actionUrl);
  });
  expect(screen.getByRole("link", { name: "Continue to payment confirmation" }).getAttribute("href")).toBe(
    options.actionUrl,
  );
}
