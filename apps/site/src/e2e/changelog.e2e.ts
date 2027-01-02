import { readFileSync } from "node:fs";
import { APP_ROUTES, localOrigins } from "@acme/config";
import { expect, test } from "@playwright/test";
import { auditAxe, fitViewport } from "../../../../tests/e2e/accessibility.ts";
import { CHANGELOG_PATH, changelogEntries, hasChangelogEntries } from "../lib/changelog.ts";

test("renders changelog state, hides empty navigation links, and meets accessibility at 360px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const response = await page.goto(`${localOrigins.site}${CHANGELOG_PATH}`);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Changelog");

  if (hasChangelogEntries) {
    await expect(page.getByRole("list", { name: "Published updates" }).getByRole("listitem")).toHaveCount(
      changelogEntries.length,
    );
  } else {
    await expect(page.getByText("No changelog entries have been published yet.")).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
    const sitemap = readFileSync(new URL("../../dist/public-site/sitemap-0.xml", import.meta.url), "utf8");
    expect(sitemap).toContain("/help");
    expect(sitemap).not.toContain("/changelog");
    await expect(page.locator(`header a[href$="${CHANGELOG_PATH}"]`)).toHaveCount(0);
    await expect(page.locator(`footer a[href$="${CHANGELOG_PATH}"]`)).toHaveCount(0);
    await expect(page.locator(`main a[href="${APP_ROUTES.help}"]`)).toBeVisible();
    await expect(page.locator(`main a[href="${APP_ROUTES.home}"]`)).toBeVisible();
  }

  await fitViewport(page);
  await auditAxe(page);
});
