import { expect, test } from "../../../tests/playwright/workspace.ts";

test("finds a way back from an unknown workspace route", async ({ page }) => {
  await page.goto("/app/missing");
  await expect(page.getByRole("heading", { name: "Page not found", level: 1 })).toBeVisible();
  await expect(page).toHaveTitle("Page not found | Lectern");

  await page.getByRole("link", { name: "Back to workspace" }).click();
  await expect(page).toHaveURL("/app");
  await expect(page.getByRole("heading", { name: "Workspace", level: 1, exact: true })).toBeVisible();
});

test("recovers after an interrupted workspace route download", async ({ page }) => {
  await page.route("**/assets/workspace-page-*.js", (route) => route.abort(), { times: 1 });
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Workspace unavailable", level: 1 })).toBeVisible();
  await expect(page).toHaveTitle("Workspace unavailable | Lectern");

  await page.getByRole("button", { name: "Reload workspace" }).click();
  await expect(page.getByRole("heading", { name: "Workspace", level: 1, exact: true })).toBeVisible();
  await expect(page).toHaveTitle("Workspace | Lectern");
});
