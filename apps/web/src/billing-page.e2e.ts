import { defaultProviders } from "@acme/config";
import { expect } from "@playwright/test";
import { approvedTester, fixtureCodes } from "../../../tests/fakes/clerk-frontend-api.ts";
import { workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { enterCode, requestCode, signInAtBilling, test } from "../tests/sign-in-e2e-helpers.ts";

test("billing returns from email sign-in and compares the plans for sale", async ({ page, frontendApi }) => {
  await page.goto("/app/billing?private=1");
  await expect(page).toHaveURL(workspaceOrigin + "/sign-in#billing");
  await requestCode(page, approvedTester);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(workspaceOrigin + "/app/billing");
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ins");
  const main = page.getByRole("main");
  await expect(main.getByRole("listitem").getByRole("heading", { level: 2 })).toHaveText([
    "Starter",
    "Plus",
    "Pro",
  ]);
  const starter = main.getByRole("listitem").first();
  await expect(starter).toContainText("300 credits per month");
  await expect(starter.getByRole("term")).toHaveText(["Monthly", "Annual"]);
  await expect(starter.getByRole("definition")).toHaveText([
    "$15.00 plus tax",
    "Choose Starter (Monthly)",
    "$144.00 plus tax",
    "Choose Starter (Annual)",
  ]);
  await expect(main.getByText(/Unused credits are nonrefundable/)).toBeVisible();
  await expect(main.getByRole("button", { name: /^Choose / })).toHaveCount(6);
});

test("an owner chooses a plan with the keyboard and reaches Dodo's payment page", async ({
  page,
  frontendApi,
}) => {
  const paymentPages: string[] = [];
  // Dodo hosts the payment page, so the test answers for it and nothing leaves this machine.
  await page.route(`${defaultProviders.dodo.checkoutOrigin}/**`, (route) => {
    paymentPages.push(route.request().url());
    return route.fulfill({ contentType: "text/html", body: "<title>Payment page</title>" });
  });
  await signInAtBilling(page, approvedTester, fixtureCodes.valid);
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ins");
  const annual = page.getByRole("button", { name: "Choose Starter (Annual)" });
  await expect(annual).toHaveAccessibleDescription(/^\$144\.00 plus tax Unused credits are nonrefundable\./);
  await annual.press("Enter");
  await expect(page).toHaveTitle("Payment page");
  expect(paymentPages).toEqual([
    expect.stringMatching(/^https:\/\/test\.checkout\.dodopayments\.com\/session\/cks_offline_\d+$/),
  ]);
  await page.goBack();
  await expect(page.getByRole("status")).toContainText("Confirming your payment");
  const resume = page.getByRole("link", { name: "Continue checkout" });
  await expect(resume).toBeVisible();
  await expect(resume).toHaveAttribute("href", paymentPages[0] ?? "");
});

test("sign-in ignores a destination the link names", async ({ page, frontendApi }) => {
  await page.goto("/sign-in?redirect_url=https://evil.example/#//evil.example/");
  await requestCode(page, approvedTester);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(workspaceOrigin + "/app");
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ins");
});

test("Google sign-in preserves billing and keyboard users can reopen it from both menus", async ({
  page,
  frontendApi,
}) => {
  await page.goto("/app/billing");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(workspaceOrigin + "/app/billing");
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ins");
  const commands = page.getByRole("button", { name: "Search commands..." });
  await commands.press("Enter");
  await expect(page.getByRole("dialog", { name: "Search commands..." })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(commands).toBeFocused();
  for (const palette of [false, true]) {
    await page.goto("/app");
    await expect(page.getByRole("heading", { name: "Workspace", exact: true })).toBeVisible();
    if (palette) {
      await page.keyboard.press("Control+k");
      const search = page.getByRole("dialog").getByRole("combobox");
      await expect(search).toBeFocused();
      await search.fill("Bill");
      await expect(page.getByRole("option", { name: "Billing" })).toBeVisible();
    } else {
      await page.getByRole("navigation", { name: "Account" }).getByRole("link", { name: "Billing" }).focus();
    }
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(workspaceOrigin + "/app/billing");
    await expect(page.getByRole("heading", { name: "Billing", level: 1 })).toBeVisible();
  }
});
