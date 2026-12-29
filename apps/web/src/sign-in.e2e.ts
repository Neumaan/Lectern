import { expect, type Page } from "@playwright/test";
import {
  approvedTester,
  fixtureCodes,
  newCustomer,
  unreachableTester,
} from "../../../tests/fakes/clerk-frontend-api.ts";
import { workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import {
  enterCode,
  expectIsolatedSession,
  expectNoRegistration,
  requestCode,
  test,
} from "../tests/sign-in-e2e-helpers.ts";

async function walkCodeStates(page: Page) {
  await requestCode(page, approvedTester);
  await expect(page.getByText(`Enter the 6-digit code sent to ${approvedTester}.`)).toBeVisible();
  await expect(page.getByLabel("Verification code")).toBeFocused();
  await enterCode(page, "000000");
  await expect(page.getByRole("alert")).toHaveText(
    "That code is incorrectCheck the code in your email and try again.",
  );
  await expect(page.getByLabel("Verification code")).toHaveAttribute("aria-describedby", "sign-in-problem");
  await enterCode(page, fixtureCodes.expired);
  await expect(page.getByRole("alert")).toHaveText("That code has expiredSend a new code to continue.");
  await expect(page.getByRole("button", { name: "Send a new code" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("We sent a new code.Codes expire after a few minutes.");
}

test("an approved tester signs in with an email code, always lands on /app and keeps the session", async ({
  page,
  context,
  frontendApi,
}) => {
  await page.goto("/app/library?private=1");
  await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
  await page.goto("/sign-in?redirect_url=https%3A%2F%2Fevil.example%2Fapp&returnTo=%2Fapp%2Flibrary");
  await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeFocused();
  await walkCodeStates(page);
  const bootstrap = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/rpc/workspace/bootstrap",
  );
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  expect(await (await bootstrap).json()).toEqual({
    json: { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides" }] },
  });
  await expect(page.getByRole("heading", { name: "Workspace", level: 1, exact: true })).toBeVisible();
  expect((await page.reload())?.status()).toBe(200);
  await page.goto("/sign-in");
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  await expectIsolatedSession(context, frontendApi);
});

test("an unapproved email is refused without registration and the provider can fail safely", async ({
  page,
  frontendApi,
}) => {
  await page.goto("/sign-in");
  await requestCode(page, "someone@lectern.test");
  await expect(page.getByRole("alert")).toHaveText(
    "This email can't sign inOnly approved testers can sign in. Check the address or ask the owner for access.",
  );
  await expect(page.getByLabel("Email address")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("link", { name: "New here? Create an account" })).toHaveAttribute(
    "href",
    "/sign-up",
  );
  await requestCode(page, unreachableTester);
  await expect(page.getByRole("alert")).toHaveText("Sign-in is unavailableTry again in a moment.");
  expectNoRegistration(frontendApi);
  expect((await page.goto("/app"))?.url()).toBe(`${workspaceOrigin}/sign-in`);
});

test("repeated submissions while a code is being sent start one challenge", async ({ page, frontendApi }) => {
  await page.goto("/sign-in");
  const release = frontendApi.hold("POST /v1/client/sign_ins");
  await page.getByLabel("Email address").fill(approvedTester);
  await page.getByLabel("Email address").press("Enter");
  const sending = page.getByRole("button", { name: "Sending code…" });
  await expect(sending).toBeDisabled();
  await sending.click({ force: true });
  await page.keyboard.press("Enter");
  release();
  await expect(page.getByLabel("Verification code")).toBeFocused();
  expect(frontendApi.calls.filter((call) => call === "POST /v1/client/sign_ins")).toHaveLength(1);
});

test("a new customer signs up with an email code once and always lands on /app", async ({ page, frontendApi }) => {
  await page.goto("/sign-up?redirect_url=https%3A%2F%2Fevil.example%2Fapp&returnTo=%2Fapp%2Flibrary");
  await expect(page.getByRole("heading", { name: "Create an account", level: 1 })).toBeVisible();
  await requestCode(page, approvedTester);
  await expect(page.getByRole("alert")).toHaveText(
    "We can't create an account with this emailCheck the address, or sign in if you already have an account.",
  );
  const release = frontendApi.hold("POST /v1/client/sign_ups");
  await page.getByLabel("Email address").fill(newCustomer);
  await page.getByLabel("Email address").press("Enter");
  await expect(page.getByRole("button", { name: "Sending code…" })).toBeDisabled();
  release();
  await expect(page.getByLabel("Verification code")).toBeFocused();
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  expect(frontendApi.calls.filter((call) => call === "POST /v1/client/sign_ups")).toHaveLength(2);
  await page.goto("/sign-up");
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
});
