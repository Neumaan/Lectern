import { defaultProviders } from "@acme/config";
import type { Page } from "@playwright/test";
import { approvedTester, fixtureCodes } from "../../../tests/fakes/clerk-frontend-api.ts";
import { payFakeDodoSession, workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { enterCode, requestCode, test } from "../tests/sign-in-e2e-helpers.ts";
import { expect } from "@playwright/test";

async function ensurePaid(page: Page) {
  await page.goto("/sign-in");
  await requestCode(page, approvedTester);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(workspaceOrigin + "/app");
  await page.goto("/app/billing");
  const buy = page.getByRole("button", { name: "Choose Starter (Annual)", exact: true });
  const resume = page.getByRole("link", { name: "Continue checkout", exact: true });
  const active = page.getByRole("heading", { name: "Starter plan", exact: true });
  await expect
    .poll(async () => (await buy.isVisible()) || (await resume.isVisible()) || (await active.isVisible()))
    .toBe(true);
  if (await active.isVisible()) return;
  if (await resume.isVisible()) {
    const href = await resume.getAttribute("href");
    const sessionId = href ? /\/session\/(cks_offline_\d+)$/u.exec(href)?.[1] : undefined;
    if (sessionId === undefined) throw new Error("Expected the pending Dodo session");
    await payFakeDodoSession(page.request, sessionId);
    return;
  }
  let sessionId: string | undefined;
  await page.route(`${defaultProviders.dodo.checkoutOrigin}/**`, (route) => {
    sessionId = /\/session\/(cks_offline_\d+)$/u.exec(route.request().url())?.[1];
    return route.fulfill({ contentType: "text/html", body: "<title>Payment page</title>" });
  });
  await buy.press("Enter");
  await expect(page).toHaveTitle("Payment page");
  if (sessionId === undefined) throw new Error("Expected the Dodo session");
  await payFakeDodoSession(page.request, sessionId);
}

async function assertCompetingBriefResolution(
  page: Page,
  context: { newPage(): Promise<Page> },
  brief: ReturnType<Page["getByRole"]>,
) {
  const otherTab = await context.newPage();
  await otherTab.goto(workspaceOrigin + "/app/create");
  const otherBrief = otherTab.getByRole("textbox", { name: "Your brief" });
  await expect(otherBrief).toHaveValue("A launch presentation for our product team");
  await brief.fill("The first tab's saved revision");
  await expect(page.getByRole("status")).toHaveText("Brief saved");
  await otherBrief.fill("The second tab's local revision");
  await expect(otherTab.getByRole("alert")).toContainText("This brief changed in another tab or device.");
  await expect(otherBrief).toHaveValue("The second tab's local revision");
  await otherTab.getByRole("button", { name: "Use the saved brief" }).press("Enter");
  await expect(otherBrief).toHaveValue("The first tab's saved revision");
  await otherTab.close();
}

async function assertGuidanceAndViewport(page: Page) {
  await page.getByRole("button", { name: "Dismiss guidance" }).press("Enter");
  await page.reload();
  await expect(page.getByRole("button", { name: "Show guidance" })).toBeVisible();
  await page.getByRole("button", { name: "Show guidance" }).press("Enter");
  await expect(page.getByRole("heading", { name: "A little guidance" })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
}

async function hasBriefInWebStorage(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    [localStorage, sessionStorage].some((storage) => {
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key !== null && (storage.getItem(key) ?? "").includes("saved revision")) return true;
      }
      return false;
    }),
  );
}

test("an owner saves, recovers and resolves a competing brief on a small screen without creating a deck", async ({
  page,
  context,
  frontendApi,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ensurePaid(page);
  expect(frontendApi.calls).toContain("POST /v1/client/sign_ins");
  await page.goto("/app/create");
  const brief = page.getByRole("textbox", { name: "Your brief" });
  await expect(brief).toBeVisible();
  await brief.focus();
  await brief.fill("A launch presentation for our product team");
  await expect(page.getByRole("status")).toHaveText("Brief saved");
  await page.reload();
  await expect(brief).toHaveValue("A launch presentation for our product team");
  await expect(page.getByRole("button", { name: "Create deck", exact: true })).toBeDisabled();
  await expect(
    page.getByText("Deck creation will be available in a later release. Writing a brief uses no credits."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload files" })).toHaveCount(0);
  await assertCompetingBriefResolution(page, context, brief);
  await assertGuidanceAndViewport(page);
  expect(await hasBriefInWebStorage(page)).toBe(false);
});
