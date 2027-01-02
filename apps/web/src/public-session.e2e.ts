import { localOrigins } from "@acme/config";
import { expect, type Page } from "@playwright/test";
import { approvedTester, fixtureCodes } from "../../../tests/fakes/clerk-frontend-api.ts";
import { setClerkSessionStatus, workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { enterCode, requestCode, test } from "../tests/sign-in-e2e-helpers.ts";

test.afterEach(async ({ request }) => {
  await setClerkSessionStatus(request, "active");
});

async function expectReloadStatusFalse(site: Page, statusUrl: string) {
  const response = site.waitForResponse(statusUrl);
  await site.reload();
  expect(await (await response).json()).toBe(false);
}

test("the public site shows workspace access only while signed in", async ({ page, context, frontendApi }) => {
  await page.goto("/sign-in");
  await requestCode(page, approvedTester);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ins");
  const site = await context.newPage();
  const header = site.locator("header");
  const open = header.getByRole("link", { name: "Open workspace" });
  const signIn = header.getByRole("link", { name: "Sign in", exact: true });
  await site.goto(localOrigins.site);
  await expect(open).toBeVisible();
  await expect(signIn).toBeHidden();

  const statusUrl = `${workspaceOrigin}/sign-in/session/status`;
  await setClerkSessionStatus(site.request, "unavailable");
  await expectReloadStatusFalse(site, statusUrl);
  await expect(open).toBeHidden();
  await expect(signIn).toBeVisible();
  await setClerkSessionStatus(site.request, "active");

  // Help renders both Sign in and Get started side by side via WorkspaceLinks.
  const helpOpen = site.getByRole("link", { name: "Open workspace" });
  const helpSignIn = site.getByRole("link", { name: "Sign in", exact: true });
  const helpStart = site.getByRole("link", { name: "Get started" });
  await site.goto(`${localOrigins.site}/help`);
  await expect(helpOpen).toBeVisible();
  await expect(helpSignIn).toBeHidden();
  await expect(helpStart).toBeHidden();

  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
  await expectReloadStatusFalse(site, statusUrl);
  await expect(helpOpen).toBeHidden();
  await expect(helpSignIn).toHaveAttribute("href", `${workspaceOrigin}/sign-in`);
  await expect(helpStart).toHaveAttribute("href", `${workspaceOrigin}/sign-up`);
});
