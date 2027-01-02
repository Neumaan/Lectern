import { defaultProviders } from "@acme/config";
import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { approvedTester, fixtureCodes, newCustomer } from "../../../tests/fakes/clerk-frontend-api.ts";
import { payFakeDodoSession, workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { enterCode, requestCode, signInAtBilling, test } from "../tests/sign-in-e2e-helpers.ts";

const sessionUrlPattern = /^https:\/\/test\.checkout\.dodopayments\.com\/session\/(cks_offline_\d+)$/u;
const overviewPendingSchema = z.object({
  json: z.object({ pendingPayment: z.object({ orderId: z.string() }).optional() }),
});

async function startStarterAnnualCheckout(page: Page): Promise<string> {
  let capturedSessionId: string | undefined;
  await page.route(`${defaultProviders.dodo.checkoutOrigin}/**`, (route) => {
    const match = sessionUrlPattern.exec(route.request().url());
    capturedSessionId = match?.[1];
    return route.fulfill({ contentType: "text/html", body: "<title>Payment page</title>" });
  });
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

async function readPendingOrderId(page: Page): Promise<string | undefined> {
  const response = await page.waitForResponse((res) => res.url().includes("/billing/overview"));
  const parsed = overviewPendingSchema.safeParse(await response.json());
  return parsed.success ? parsed.data.json.pendingPayment?.orderId : undefined;
}

async function ensurePendingStarterSession(page: Page): Promise<string> {
  const pendingOrderId = readPendingOrderId(page);
  await signInAtBilling(page, approvedTester, fixtureCodes.valid);
  const resume = page.getByRole("link", { name: "Continue checkout" });
  const choose = page.getByRole("button", { name: "Choose Starter (Annual)" });
  await expect(resume.or(choose).first()).toBeVisible();
  if (await resume.isVisible()) {
    const orderId = await pendingOrderId;
    if (orderId) {
      await page.evaluate((id) => window.sessionStorage.setItem("billing.checkoutOrderId", id), orderId);
    }
    const href = await resume.getAttribute("href");
    const match = href ? sessionUrlPattern.exec(href) : null;
    if (match?.[1]) return match[1];
  }
  return startStarterAnnualCheckout(page);
}

test("returning before the payment event arrives strips query params, shows pending, and grants nothing", async ({
  page,
  frontendApi,
}) => {
  const sessionId = await ensurePendingStarterSession(page);
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ins");
  expect(sessionId).toMatch(/^cks_offline_\d+$/u);
  await openCheckoutReturn(page, "Confirming your payment");
  await expect(page.locator("body")).not.toContainText("pay_spoofed");
  await returnToBilling(page);
  await expect(page.getByRole("status")).toContainText("Confirming your payment");
  await expect(page.getByRole("button", { name: "Choose Starter (Annual)" })).toHaveCount(0);
  await expect(page.getByText("Starter plan")).toHaveCount(0);
  await payFakeDodoSession(page.request, sessionId);
  await expect(page.getByRole("heading", { name: "Starter plan", level: 2 })).toBeVisible();
  await expect(page.getByText("300 credits available.")).toBeVisible();
});

test("choosing a plan, paying on the fake Dodo page, and returning confirms the plan and balance", async ({
  page,
  frontendApi,
}) => {
  await page.goto("/sign-up");
  await requestCode(page, newCustomer);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(workspaceOrigin + "/app");
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ups");
  await page.goto("/app/billing");
  const sessionId = await startStarterAnnualCheckout(page);
  await payFakeDodoSession(page.request, sessionId);
  await page.goto("/app/billing/checkout/return");
  await expect(page).toHaveURL(workspaceOrigin + "/app/create");
  await page.goto("/app/billing");
  await expect(page.getByRole("heading", { name: "Starter plan", level: 2 })).toBeVisible();
  await expect(page.getByText("300 credits available.")).toBeVisible();
});
