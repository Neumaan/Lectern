import { expect, test } from "@playwright/test";
import local from "./config/local-stack.json" with { type: "json" };

test("starts all applications before the browser suite navigates across them", async ({ page }) => {
  const site = `http://${local.host}:${local.ports.site}`;
  const workspace = `http://${local.host}:${local.ports.web}/app`;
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
