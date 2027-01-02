import { localOrigins } from "@acme/config";
import { expect, test } from "@playwright/test";
import { auditAxe } from "../../../../tests/e2e/accessibility.ts";

test("the public footer switches theme by keyboard and remembers it across pages", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(localOrigins.site);
    const root = page.locator("html");
    const toggle = page.locator("[data-site-footer]").getByRole("button", { name: "Dark", exact: true });
    await expect(root).toHaveAttribute("data-theme", "light");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.press("Space");
    await expect(root).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    await page.goto(`${localOrigins.site}/help`);
    await expect(root).toHaveAttribute("data-theme", "dark");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await auditAxe(page);
    await toggle.press("Enter");
    await expect(root).toHaveAttribute("data-theme", "light");
  }
});
