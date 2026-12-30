import { localOrigins } from "@acme/config";
import { expect, test } from "@playwright/test";

test("help offers working sign-in and signup links even without JavaScript", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto(`${localOrigins.site}/help`);
    await expect(page.getByText("Select Sign in below")).toBeVisible();
    await expect(page.getByText("Use Open workspace below")).toBeHidden();
    const link = (name: string) => page.getByRole("link", { name, exact: true });
    await expect(link("Sign in")).toHaveAttribute("href", `${localOrigins.workspace}/sign-in`);
    await expect(link("Get started")).toHaveAttribute("href", `${localOrigins.workspace}/sign-up`);
    await expect(link("Open workspace")).toBeHidden();
  } finally {
    await page.close();
  }
});

test("the entry links work while the session check is pending and after a network failure", async ({ page }) => {
  const status = `${localOrigins.workspace}/sign-in/session/status`;
  const pending = Promise.withResolvers<undefined>();
  const failed = page.waitForEvent("pageerror", (error) => error.message === "CONNECTION_FAILED");
  await page.route(status, async (route) => {
    await pending.promise;
    await route.abort();
  });
  const request = page.waitForRequest(status);
  await page.goto(localOrigins.site);
  await request;
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  pending.resolve(undefined);
  await failed;
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open workspace" })).toBeHidden();
});
