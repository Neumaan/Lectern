import { localOrigins } from "@acme/config";
import { expect } from "@playwright/test";
import { approvedTester, fixtureCodes } from "../../../tests/fakes/clerk-frontend-api.ts";
import { setClerkSessionStatus, workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { enterCode, requestCode, test } from "../tests/sign-in-e2e-helpers.ts";

test.afterEach(async ({ request }) => {
  await setClerkSessionStatus(request, "active");
});

test("the public site shows workspace access only while signed in", async ({ page, context, frontendApi }) => {
  await page.goto("/sign-in");
  await requestCode(page, approvedTester);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ins");
  const site = await context.newPage();
  const open = site.getByRole("link", { name: "Open workspace" });
  const signIn = site.getByRole("link", { name: "Sign in", exact: true });
  const start = site.getByRole("link", { name: "Get started" });
  await site.goto(localOrigins.site);
  await expect(open).toBeVisible();
  await expect(signIn).toBeHidden();
  await expect(start).toBeHidden();

  const statusUrl = `${workspaceOrigin}/sign-in/session/status`;
  await setClerkSessionStatus(site.request, "unavailable");
  const unavailable = site.waitForResponse(statusUrl);
  await site.reload();
  expect(await (await unavailable).json()).toBe(false);
  await expect(open).toBeHidden();
  await expect(signIn).toBeVisible();
  await expect(start).toBeVisible();
  await setClerkSessionStatus(site.request, "active");

  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
  const status = site.waitForResponse(statusUrl);
  await site.reload();
  expect(await (await status).json()).toBe(false);
  await expect(open).toBeHidden();
  await expect(signIn).toHaveAttribute("href", `${workspaceOrigin}/sign-in`);
  await expect(start).toHaveAttribute("href", `${workspaceOrigin}/sign-up`);
});
