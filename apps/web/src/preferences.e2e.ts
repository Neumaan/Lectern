import type { Browser, Page } from "@playwright/test";
import { workspaceSessionCookie } from "@acme/auth";
import { approvedClerkToken } from "../../../tests/fakes/clerk.ts";
import {
  expect,
  test,
  workspaceListener,
  workspaceOrigin,
  workspaceStorageState,
} from "../../../tests/playwright/workspace.ts";

function recordFirstDataTheme() {
  const observer = new MutationObserver(() => {
    const theme = document.documentElement.getAttribute("data-theme");
    if (theme !== null && !document.documentElement.hasAttribute("data-first-paint-theme")) {
      document.documentElement.setAttribute("data-first-paint-theme", theme);
      observer.disconnect();
    }
  });
  // The script runs before the page's root element exists, so it watches the document.
  observer.observe(document, { attributes: true, attributeFilter: ["data-theme"], subtree: true });
}

async function verifyFreshContextTheme(browser: Browser) {
  const freshContext = await browser.newContext({ baseURL: workspaceOrigin, storageState: workspaceStorageState });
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
}

async function selectAndSaveTheme(page: Page, label: string) {
  await page.getByRole("radio", { name: label }).click();
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
}

test("saves app theme across reload and fresh context and blocks cross-site RPC", async ({ browser, page }) => {
  try {
    await page.goto("/app/settings/preferences");
    await expect(page.getByRole("heading", { level: 1, name: "Preferences", exact: true })).toBeVisible();
    await selectAndSaveTheme(page, "Dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.addInitScript(recordFirstDataTheme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-first-paint-theme", "dark");
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
    // Node resolves no `workspace.localhost` on Windows, so the request names the listener and brings the cookie.
    const crossSite = await page.request.post(`${workspaceListener}/private/rpc/account/preferences/update`, {
      headers: {
        cookie: `${workspaceSessionCookie}=${approvedClerkToken}`,
        origin: "https://attacker.example.test",
        "sec-fetch-site": "cross-site",
        "content-type": "application/json",
      },
      data: JSON.stringify({ json: { theme: "light" } }),
    });
    expect(crossSite.status()).toBe(401);
    await verifyFreshContextTheme(browser);
  } finally {
    await page.goto("/app/settings/preferences");
    await selectAndSaveTheme(page, "System");
  }
});
