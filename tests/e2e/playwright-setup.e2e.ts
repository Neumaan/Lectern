import { expect, test } from "../playwright/workspace.ts";
import { localOrigins } from "@acme/config";

test("starts all applications before the browser suite navigates across them", async ({ page }) => {
  const { site, workspaceUrl: workspace } = localOrigins;
  await page.goto(site);
  await page
    .getByRole("link", { name: /workspace/i })
    .first()
    .click();
  await expect(page).toHaveURL(workspace);
  await expect(page.getByRole("heading", { name: "Workspace", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Help", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`^${site}/help/?$`));
});
