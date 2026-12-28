import { expect, test, workspaceOrigin, workspaceStorageState } from "../../../tests/playwright/workspace.ts";

function recordFirstDataTheme() {
  const observer = new MutationObserver(() => {
    const theme = document.documentElement.getAttribute("data-theme");
    if (theme !== null && !document.documentElement.hasAttribute("data-first-paint-theme")) {
      document.documentElement.setAttribute("data-first-paint-theme", theme);
      observer.disconnect();
    }
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
}

test("saves app theme across reload and fresh context and blocks cross-site RPC", async ({ browser, page }) => {
  try {
    await page.goto("/app/settings/preferences");
    await expect(page.getByRole("heading", { level: 1, name: "Preferences", exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Dark" }).click();
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.addInitScript(recordFirstDataTheme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-first-paint-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();

    // Send a cross-site request from the signed-in context so the test proves the forwarder
    // rejects cross-site origins even when the session cookie is valid.
    const crossSite = await page.request.post("/private/rpc/account/preferences/update", {
      headers: {
        origin: "https://attacker.example.test",
        "sec-fetch-site": "cross-site",
        "content-type": "application/json",
      },
      data: JSON.stringify({ json: { theme: "light" } }),
    });
    expect(crossSite.status()).toBe(401);

    const freshContext = await browser.newContext({
      baseURL: workspaceOrigin,
      storageState: workspaceStorageState,
    });
    try {
      const freshPage = await freshContext.newPage();
      await freshPage.addInitScript(recordFirstDataTheme);
      await freshPage.goto("/app/settings/preferences");
      await expect(freshPage.locator("html")).toHaveAttribute("data-first-paint-theme", "system");
      await expect(freshPage.getByRole("radio", { name: "Dark" })).toBeChecked();
      await expect(freshPage.locator("html")).toHaveAttribute("data-theme", "dark");

      await freshPage.reload();
      await expect(freshPage.locator("html")).toHaveAttribute("data-first-paint-theme", "dark");
    } finally {
      await freshContext.close();
    }
  } finally {
    await page.goto("/app/settings/preferences");
    await page.getByRole("radio", { name: "System" }).click();
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  }
});
