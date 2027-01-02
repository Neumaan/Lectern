import { localOrigins } from "@acme/config";
import { expect, test } from "@playwright/test";
import { auditAxe, fitViewport } from "../../../../tests/e2e/accessibility.ts";

test("searches the built help index by keyboard at 360px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  expect((await page.goto(`${localOrigins.site}/help`))?.status()).toBe(200);
  const search = page.getByRole("button", { name: "Search" });
  await search.press("Enter");
  const dialog = page.getByRole("dialog");
  const query = dialog.getByRole("textbox");
  await query.fill("verified email address");
  const result = dialog
    .getByRole("link", { name: "Signing in and account access", exact: true })
    .and(dialog.locator('a[href="/help/sign-in/"]'));
  await expect(result).toBeVisible();
  await result.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Signing in and account access");
  await expect(page.getByRole("link", { name: "Help center" })).toBeVisible();
  await fitViewport(page);
  await auditAxe(page);
});

test("the desktop search shortcut matches the visible button label", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${localOrigins.site}/help`);
  await expect(page.getByRole("button", { name: /Search/ }).getByText("Search", { exact: true })).toBeVisible();
  await auditAxe(page);
});

test("browses Help categories and related guides by keyboard on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`${localOrigins.site}/help`);
  const account = page.getByRole("region", { name: "Account access" });
  await expect(account.getByRole("link")).toHaveCount(1);
  await expect(account).toContainText("Signing in and account access");
  await expect(page.getByRole("region", { name: "Plans & credits" }).getByRole("link")).toHaveText([
    "Plans",
    "Credits",
  ]);
  const billing = page.getByRole("region", { name: "Billing & cancellation" });
  await billing.getByRole("link", { name: "Payments" }).press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Payments");
  await page.getByRole("link", { name: "Cancelling", exact: true }).first().press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cancelling");
  await fitViewport(page);
  await auditAxe(page);
});
