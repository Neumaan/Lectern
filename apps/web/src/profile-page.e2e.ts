import { APP_ROUTES, defaultPublicContent } from "@acme/config";
import { expect } from "@playwright/test";
import { approvedTester, fixtureCodes } from "../../../tests/fakes/clerk-frontend-api.ts";
import { workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { enterCode, requestCode, test } from "../tests/sign-in-e2e-helpers.ts";

const { copy, navigation } = defaultPublicContent;

// The `frontendApi` fixture stands in for Clerk, so the test has to ask for it.
test("a customer signs in, changes the profile name and keeps it after a reload", async ({
  page,
  frontendApi,
}) => {
  await page.goto(APP_ROUTES.signIn);
  await requestCode(page, approvedTester);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(`${workspaceOrigin}${APP_ROUTES.workspace}`);
  expect(frontendApi.calls).not.toEqual([]);

  await page.getByRole("link", { name: navigation.profileLabel, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: copy.profileHeading, exact: true })).toBeVisible();
  const name = page.getByLabel(copy.displayNameLabel);
  const save = page.getByRole("button", { name: copy.saveProfileLabel });
  await name.fill("   ");
  await save.click();
  await expect(page.getByRole("alert").getByText(copy.displayNameRequiredMessage)).toBeVisible();

  await name.fill("  Browser Check Name  ");
  await save.click();
  await expect(page.getByRole("status").getByText(copy.profileSavedMessage)).toBeVisible();
  await page.reload();
  await expect(name).toHaveValue("Browser Check Name");
});
