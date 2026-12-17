import { expect, test } from "@playwright/test";

test("opens the workspace directly and after reload", async ({ page }) => {
  const response = await page.goto("/app");
  expect(response?.status()).toBe(200);
  const heading = page.getByRole("heading", { level: 1, name: "Workspace", exact: true });
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle("Workspace | Slides");
  await expect(page.getByText("Visit the Help center for Slides documentation.")).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL("/app");
  await expect(heading).toBeVisible();
  await expect(page).toHaveTitle("Workspace | Slides");
});
