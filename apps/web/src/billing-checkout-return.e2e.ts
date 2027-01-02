import { defaultProviders } from "@acme/config";
import { expect, type Page } from "@playwright/test";
import { approvedTester, fixtureCodes } from "../../../tests/fakes/clerk-frontend-api.ts";
import { payFakeDodoSession, workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { signInAtBilling, test } from "../tests/sign-in-e2e-helpers.ts";

const sessionUrlPattern = /^https:\/\/test\.checkout\.dodopayments\.com\/session\/(cks_offline_\d+)$/u;

async function startStarterAnnualCheckout(page: Page): Promise<string> {
  let capturedSessionId: string | undefined;
  await page.route(`${defaultProviders.dodo.checkoutOrigin}/**`, (route) => {
    const match = sessionUrlPattern.exec(route.request().url());
    capturedSessionId = match?.[1];
    return route.fulfill({ contentType: "text/html", body: "<title>Payment page</title>" });
  });
  await signInAtBilling(page, approvedTester, fixtureCodes.valid);
  await page.getByRole("button", { name: "Choose Starter (Annual)" }).press("Enter");
  await expect(page).toHaveTitle("Payment page");
  if (capturedSessionId === undefined) throw new Error("Expected a fake Dodo checkout session ID.");
  return capturedSessionId;
}

async function openCheckoutReturn(page: Page, expectedStatus: string) {
  await page.goto(
    "/app/billing/checkout/return?status=succeeded&payment_id=pay_spoofed&email=buyer-secret@example.com",
  );
  await expect(page).toHaveURL(workspaceOrigin + "/app/billing/checkout/return");
  await expect(page.getByRole("status")).toContainText(expectedStatus);
  await expect(page.locator("body")).not.toContainText("buyer-secret@example.com");
}

async function returnToBilling(page: Page) {
  await page.getByRole("link", { name: "Back to billing" }).click();
  await expect(page).toHaveURL(workspaceOrigin + "/app/billing");
}

test("returning before the payment event arrives strips query params, shows pending, and grants nothing", async ({
  page,
}) => {
  const sessionId = await startStarterAnnualCheckout(page);
  expect(sessionId).toMatch(/^cks_offline_\d+$/u);
  await openCheckoutReturn(page, "Confirming your payment");
  await expect(page.locator("body")).not.toContainText("pay_spoofed");
  await returnToBilling(page);
  await expect(page.getByRole("button", { name: "Choose Starter (Annual)" })).toBeVisible();
  await expect(page.getByText("Starter plan")).toHaveCount(0);
});

test("choosing a plan, paying on the fake Dodo page, and returning confirms the plan and balance", async ({
  page,
}) => {
  const sessionId = await startStarterAnnualCheckout(page);
  await payFakeDodoSession(page.request, sessionId);
  await openCheckoutReturn(page, "Payment confirmed");
  await returnToBilling(page);
  await expect(page.getByRole("heading", { name: "Starter plan", level: 2 })).toBeVisible();
  await expect(page.getByText("300 credits available.")).toBeVisible();
});
