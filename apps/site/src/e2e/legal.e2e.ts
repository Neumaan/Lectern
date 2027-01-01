import { readFileSync } from "node:fs";
import { localOrigins } from "@acme/config";
import { expect, test } from "@playwright/test";
import { auditAxe } from "../../../../tests/e2e/accessibility.ts";

for (const [slug, title] of [
  ["terms", "Terms of Service"],
  ["privacy", "Privacy Policy"],
  ["refunds", "Refund Policy"],
] as const) {
  test(`serves the unpublished ${slug} page without indexing it`, async ({ page }) => {
    const response = await page.goto(`${localOrigins.site}/legal/${slug}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    await expect(page.locator("article dl :is(dt, dd)")).toHaveText([
      "Version",
      "Not yet published",
      "Effective date",
      "Pending approval",
    ]);
    await expect(page.locator("article p")).toHaveText(
      "This document has not been published yet. Approved text will appear here before public launch.",
    );
    await auditAxe(page);
  });
}

test("keeps unpublished legal routes out of navigation and the built sitemap", async ({ page }) => {
  await page.goto(localOrigins.site);
  await expect(page.locator('header a[href*="/legal/"], footer a[href*="/legal/"]')).toHaveCount(0);
  const sitemap = readFileSync(new URL("../../dist/public-site/sitemap-0.xml", import.meta.url), "utf8");
  expect(sitemap).toContain("/help");
  expect(sitemap).not.toContain("/legal/");
});
