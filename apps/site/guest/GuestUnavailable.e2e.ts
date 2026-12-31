import { defaultPublicContent, localOrigins } from "@acme/config";
import { expect, test } from "@playwright/test";

test("renders the guest unavailable state on direct visits and refreshes", async ({ page }) => {
  const path = "/unavailable-artifact/unavailable-content";
  const share = localOrigins.guest;
  const publicSite = localOrigins.site;
  for (const origin of [share, publicSite, share]) {
    const response = await page.goto(origin + path);
    expect(response?.status()).toBe(404);
    const unavailable = page.getByRole("heading", { name: defaultPublicContent.copy.guestUnavailableHeading });
    await expect(unavailable).toHaveCount(origin === share ? 1 : 0);
    if (origin === share) {
      expect(response?.headers()["cache-control"]).toBe("no-store");
      expect(await response?.text()).not.toContain("unavailable-artifact");
      expect((await page.reload())?.status()).toBe(404);
      await expect(unavailable).toBeVisible();
    }
  }
});
