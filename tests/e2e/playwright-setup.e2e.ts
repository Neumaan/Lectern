import { expect, test } from "../playwright/workspace.ts";
import { localStack as local } from "@acme/local-stack";

test("starts all applications before the browser suite navigates across them", async ({ page }) => {
  const site = `http://${local.host}:${local.ports.site}`;
  const workspace = `http://${local.workspaceHost}:${local.ports.web}/app`;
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
