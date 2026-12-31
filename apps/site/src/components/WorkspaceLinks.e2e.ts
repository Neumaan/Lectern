import { localOrigins } from "@acme/config";
import { expect, test } from "@playwright/test";

test.describe("public help without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("help offers working sign-in and signup links even without JavaScript", async ({ page }) => {
    await page.goto(`${localOrigins.site}/help`);
    await expect(page.getByText("Select Sign in below")).toBeVisible();
    await expect(page.getByText("Use Open workspace below")).toBeHidden();
    const link = (name: string) => page.getByRole("link", { name, exact: true });
    await expect(link("Sign in")).toHaveAttribute("href", `${localOrigins.workspace}/sign-in`);
    await expect(link("Get started")).toHaveAttribute("href", `${localOrigins.workspace}/sign-up`);
    await expect(link("Open workspace")).toBeHidden();
  });
});
