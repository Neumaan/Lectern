import { APP_ROUTES } from "@acme/config";
import { localStack as local } from "@acme/local-stack";
import { expect, type Page } from "@playwright/test";
import { enterCode, requestCode, test } from "../../apps/web/tests/sign-in-e2e-helpers.ts";
import { makeSessionState } from "../../apps/web/tests/server-helpers.ts";
import { accountPages, type AccountPage } from "../../config/ui-routes.ts";
import { approvedTester, fixtureCodes } from "../fakes/clerk-frontend-api.ts";
import { staffSessionToken, workspaceOrigin } from "../playwright/workspace.ts";
import { auditAxe, fitViewport, viewports } from "./accessibility.ts";

/** A customer needs a real sign-in, because the handoff creates the account that the settings pages read. */
const enter: Record<AccountPage["visitor"], (page: Page) => Promise<void>> = {
  guest: () => Promise.resolve(),
  customer: async (page) => {
    await page.goto(APP_ROUTES.signIn);
    await requestCode(page, approvedTester);
    await enterCode(page, fixtureCodes.valid);
    await expect(page).toHaveURL(workspaceOrigin + APP_ROUTES.workspace);
  },
  staff: async (page) => {
    await page.context().addCookies(makeSessionState(staffSessionToken(), local.workspaceHost).cookies);
  },
};

for (const { path, visitor, heading } of accountPages) {
  // The `frontendApi` fixture stands in for Clerk, so the test has to ask for it.
  test(`${path} passes axe and fits every viewport for a ${visitor}`, async ({ page, frontendApi }) => {
    await enter[visitor](page);
    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await page.waitForLoadState("networkidle");
      await fitViewport(page);
      await auditAxe(page);
    }
    expect(frontendApi.calls.includes("POST /v1/client/sign_ins")).toBe(visitor === "customer");
  });
}
