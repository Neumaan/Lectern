import { privateSessionPath } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import { localStack as local } from "@acme/local-stack";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import {
  approvedTester,
  fixtureCodes,
  newCustomer,
  newCustomerSession,
} from "../../../tests/fakes/clerk-frontend-api.ts";
import { setClerkSessionStatus, workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import {
  enterCode,
  expectIsolatedSession,
  expectNoRegistration,
  requestCode,
  test,
  type FrontendApi,
} from "../tests/sign-in-e2e-helpers.ts";

test("an approved tester signs in with Google and lands on /app", async ({ page, context, frontendApi }) => {
  await page.goto("/app/library?private=1");
  await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
  await page.goto("/sign-in?returnTo=%2Fapp%2Flibrary&redirect_url=https%3A%2F%2Fevil.example");
  await page.getByRole("button", { name: "Continue with Google" }).click({ timeout: 2000 });
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  await expect(page.getByRole("heading", { name: "Workspace", exact: true })).toBeVisible();
  await expectIsolatedSession(context, frontendApi);
});

/** Signs a new customer up one way and back in the other way, and returns the accounts after each. */
async function accountsAfterEach(
  { page, context, frontendApi }: { page: Page; context: BrowserContext; frontendApi: FrontendApi },
  signUp: () => Promise<void>,
  signIn: () => Promise<void>,
) {
  frontendApi.useGoogleOutcome("new");
  await page.goto("/sign-up");
  await signUp();
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  const signedUp = frontendApi.users.list();
  await context.clearCookies();
  await page.goto("/sign-in");
  await signIn();
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  const signUps = frontendApi.calls.filter((call) => call === "POST /v1/client/sign_ups").length;
  return { signedUp, signedIn: frontendApi.users.list(), signUps };
}

const bothAccounts = [
  [approvedTester, "user_fixture"],
  [newCustomer, newCustomerSession.subject],
];
const oneNewAccount = { signedUp: bothAccounts, signedIn: bothAccounts, signUps: 1 };

const continueWithGoogle = (page: Page) => page.getByRole("button", { name: "Continue with Google" }).click();

async function continueWithEmail(page: Page) {
  await requestCode(page, newCustomer);
  await enterCode(page, fixtureCodes.valid);
}

test("a new customer continues with Google from /sign-up and recovers with email code", async ({
  page,
  context,
  frontendApi,
}) => {
  const accounts = await accountsAfterEach(
    { page, context, frontendApi },
    () => continueWithGoogle(page),
    () => continueWithEmail(page),
  );
  expect(accounts).toEqual(oneNewAccount);
});

test("a customer who signed up with an email code continues with Google into the same account", async ({
  page,
  context,
  frontendApi,
}) => {
  const accounts = await accountsAfterEach(
    { page, context, frontendApi },
    () => continueWithEmail(page),
    () => continueWithGoogle(page),
  );
  expect(accounts).toEqual(oneNewAccount);
});

for (const [outcome, message] of [
  ["unapproved", "We can't create an account with this email"],
  ["cancelled", "Google sign-in was cancelled"],
  ["failed", "Sign-in is unavailable"],
  ["unavailable", "Sign-in is unavailable"],
] as const) {
  test(`Google sign-in reports ${outcome} and leaves the workspace closed`, async ({
    page,
    context,
    frontendApi,
  }) => {
    frontendApi.useGoogleOutcome(outcome);
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page.getByRole("alert")).toContainText(message);
    await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
    const retry = page.getByRole("button", { name: "Continue with Google" });
    await expect(retry).toBeFocused();
    await expect(retry).toHaveAttribute("aria-describedby", "sign-in-problem");
    expect((await context.cookies(workspaceOrigin)).map(({ name }) => name)).not.toContain(workspaceSessionCookie);
    expect(frontendApi.users.list()).toEqual([[approvedTester, "user_fixture"]]);
    expect((await page.goto("/app"))?.url()).toBe(`${workspaceOrigin}/sign-in`);
  });
}

for (const method of ["email", "Google"] as const) {
  test(`an existing ${method} session loses access after tester removal`, async ({
    page,
    context,
    request,
    frontendApi,
  }) => {
    const apiOrigin = `http://${local.host}:${local.ports.api}`;
    const signIn = () =>
      method === "Google"
        ? page.getByRole("button", { name: "Continue with Google" }).click()
        : requestCode(page, approvedTester);
    await page.goto("/sign-in");
    await signIn();
    if (method === "email") await enterCode(page, fixtureCodes.valid);
    await expect(page).toHaveURL(`${workspaceOrigin}/app`);
    const session = (await context.cookies(workspaceOrigin)).find(({ name }) => name === workspaceSessionCookie);
    const privateRequest = () =>
      request.get(`${apiOrigin}${privateSessionPath}`, { headers: { authorization: `Bearer ${session?.value}` } });
    expect((await privateRequest()).status()).toBe(204);
    try {
      // An outage is not a refusal: the API says so, and the workspace stays closed until the session is checked.
      await setClerkSessionStatus(request, "unavailable");
      expect((await privateRequest()).status()).toBe(503);
      await page.reload();
      await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
      await setClerkSessionStatus(request, "revoked");
      frontendApi.removeTester();
      expect((await page.goto("/app"))?.url()).toBe(`${workspaceOrigin}/sign-in`);
      expect((await privateRequest()).status()).toBe(401);
      await signIn();
      await expect(page.getByRole("alert")).toContainText("can't sign in");
      expectNoRegistration(frontendApi);
    } finally {
      await setClerkSessionStatus(request, "active");
    }
  });
}
