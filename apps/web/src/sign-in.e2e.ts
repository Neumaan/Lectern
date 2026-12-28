import { workspaceSessionCookie } from "@acme/auth";
import { privateSessionPath } from "@acme/api-contract";
import { localStack as local } from "@acme/local-stack";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { approvedClerkToken } from "../../../tests/fakes/clerk.ts";
import {
  approvedTester,
  clerkFrontendApiOrigin,
  createClerkFrontendApi,
  fixtureCodes,
  newCustomer,
  unreachableTester,
} from "../../../tests/fakes/clerk-frontend-api.ts";
import { setClerkSessionStatus, workspaceOrigin } from "../../../tests/playwright/workspace.ts";

type FrontendApi = ReturnType<typeof createClerkFrontendApi> & { hold(route: string): () => void };

function expectNoRegistration(frontendApi: FrontendApi) {
  expect(frontendApi.calls.filter((call) => call.includes("sign_ups"))).toEqual([]);
}

async function routeFrontendApi(context: BrowserContext): Promise<FrontendApi> {
  const api = createClerkFrontendApi(workspaceOrigin);
  const held = new Map<string, Promise<unknown>>();
  const cors = {
    "access-control-allow-origin": workspaceOrigin,
    "access-control-allow-credentials": "true",
    "access-control-allow-headers": "content-type, authorization",
    "access-control-allow-methods": "GET, POST, PATCH, DELETE",
  };
  await context.route(`${clerkFrontendApiOrigin}/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const { pathname } = new URL(request.url());
    await held.get(`${request.method()} ${pathname}`);
    const response = api.handle({
      method: request.method(),
      pathname,
      form: new URLSearchParams(request.postData() ?? ""),
    });
    if (response.location)
      return route.fulfill({ status: response.status, headers: { location: response.location } });
    return route.fulfill({ status: response.status, headers: cors, json: response.json });
  });
  return Object.assign(api, {
    hold(route: string) {
      let release: (value?: unknown) => void = () => undefined;
      held.set(
        route,
        new Promise((resolve) => {
          release = resolve;
        }),
      );
      return () => {
        held.delete(route);
        release();
      };
    },
  });
}

const test = base.extend<{ frontendApi: FrontendApi }>({
  baseURL: workspaceOrigin,
  frontendApi: async ({ context }, provide) => {
    await provide(await routeFrontendApi(context));
  },
});

async function requestCode(page: Page, email: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
}

async function enterCode(page: Page, code: string) {
  await page.getByLabel("Verification code").fill(code);
  await page.getByLabel("Verification code").press("Enter");
}

async function walkCodeStates(page: Page) {
  await requestCode(page, approvedTester);
  await expect(page.getByText(`Enter the 6-digit code sent to ${approvedTester}.`)).toBeVisible();
  await expect(page.getByLabel("Verification code")).toBeFocused();

  await enterCode(page, "000000");
  await expect(page.getByRole("alert")).toHaveText(
    "That code is incorrectCheck the code in your email and try again.",
  );
  await expect(page.getByLabel("Verification code")).toBeFocused();
  await expect(page.getByLabel("Verification code")).toHaveAttribute("aria-describedby", "sign-in-problem");

  await enterCode(page, fixtureCodes.expired);
  await expect(page.getByRole("alert")).toHaveText("That code has expiredSend a new code to continue.");
  await expect(page.getByRole("button", { name: "Send a new code" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("We sent a new code.Codes expire after a few minutes.");
}

async function expectIsolatedSession(context: BrowserContext, frontendApi: FrontendApi) {
  const workspaceCookies = await context.cookies(workspaceOrigin);
  expect(workspaceCookies.find(({ name }) => name === workspaceSessionCookie)).toMatchObject({
    value: approvedClerkToken,
    domain: local.workspaceHost,
    httpOnly: true,
    sameSite: "Lax",
  });
  expect(workspaceCookies.filter(({ name }) => name.startsWith("__session"))).toEqual([]);
  const publicHosts = [
    `http://${local.host}:${local.ports.site}`,
    `http://${local.guestHost}:${local.ports.site}`,
    `http://${local.host}:${local.ports.api}`,
  ];
  expect((await context.cookies(publicHosts)).map(({ name }) => name)).not.toContain(workspaceSessionCookie);
  expect(frontendApi.calls.filter((call) => call === "POST /v1/client/sign_ins")).toHaveLength(1);
  expectNoRegistration(frontendApi);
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
  const workspaceHeading = page.getByRole("heading", { name: "Workspace", level: 1, exact: true });
  await expect(workspaceHeading).toBeVisible();

  expect((await page.reload())?.status()).toBe(200);
  await expect(workspaceHeading).toBeVisible();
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
  await expect(page.getByLabel("Email address")).toBeFocused();
  await expect(page.getByLabel("Email address")).toHaveAttribute("aria-invalid", "true");
  const signUp = page.getByRole("link", { name: "New here? Create an account" });
  await expect(signUp).toHaveAttribute("href", "/sign-up");

  await requestCode(page, unreachableTester);
  await expect(page.getByRole("alert")).toHaveText("Sign-in is unavailableTry again in a moment.");
  await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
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
  await expect(page.getByText("you accept the terms of service and the privacy notice")).toBeVisible();
  await requestCode(page, approvedTester);
  await expect(page.getByRole("alert")).toHaveText(
    "We can't create an account with this emailCheck the address, or sign in if you already have an account.",
  );
  await expect(page.getByLabel("Email address")).toBeFocused();

  const release = frontendApi.hold("POST /v1/client/sign_ups");
  await page.getByLabel("Email address").fill(newCustomer);
  await page.getByLabel("Email address").press("Enter");
  await expect(page.getByRole("button", { name: "Sending code…" })).toBeDisabled();
  await page.keyboard.press("Enter");
  release();
  await expect(page.getByLabel("Verification code")).toBeFocused();
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  expect(frontendApi.calls.filter((call) => call === "POST /v1/client/sign_ups")).toHaveLength(2);
  await page.goto("/sign-up");
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
});

test("an approved tester signs in with Google and lands on /app", async ({ page, context, frontendApi }) => {
  await page.goto("/app/library?private=1");
  await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
  await page.goto("/sign-in?returnTo=%2Fapp%2Flibrary&redirect_url=https%3A%2F%2Fevil.example");
  await page.getByRole("button", { name: "Continue with Google" }).click({ timeout: 2000 });
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  await expect(page.getByRole("heading", { name: "Workspace", exact: true })).toBeVisible();
  await expectIsolatedSession(context, frontendApi);
});

test("a new customer continues with Google from /sign-up and lands on /app", async ({ page, frontendApi }) => {
  frontendApi.useGoogleOutcome("new");
  await page.goto("/sign-up");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  expect(frontendApi.calls.filter((call) => call === "POST /v1/client/sign_ups")).toHaveLength(1);
});

test("a Google customer recovers access with an email code on the same verified address", async ({
  page,
  context,
  frontendApi,
}) => {
  frontendApi.useGoogleOutcome("new");
  await page.goto("/sign-up");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  const usersAfterSignUp = frontendApi.users.list();
  expect(usersAfterSignUp).toHaveLength(2);
  expect(usersAfterSignUp.map(([address]) => address)).toContain(newCustomer);

  await context.clearCookies();
  await page.goto("/sign-in");
  await expect(
    page.getByText(
      "If one sign-in method stops working, use the other method with the same verified email address. Lost email addresses cannot be recovered in V1.",
    ),
  ).toBeVisible();
  await requestCode(page, newCustomer);
  await enterCode(page, fixtureCodes.valid);
  await expect(page).toHaveURL(`${workspaceOrigin}/app`);
  expect(frontendApi.users.list()).toEqual(usersAfterSignUp);
  expect(frontendApi.calls.filter((call) => call === "POST /v1/client/sign_ups")).toHaveLength(1);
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
  test(`an existing ${method} session loses workspace and API access after tester removal`, async ({
    page,
    context,
    request,
    frontendApi,
  }) => {
    const apiOrigin = `http://${local.host}:${local.ports.api}`;
    const signIn = async () => {
      if (method === "Google") return page.getByRole("button", { name: "Continue with Google" }).click();
      await requestCode(page, approvedTester);
    };
    await page.goto("/sign-in");
    await signIn();
    if (method === "email") await enterCode(page, fixtureCodes.valid);
    await expect(page).toHaveURL(`${workspaceOrigin}/app`);
    const session = (await context.cookies(workspaceOrigin)).find(({ name }) => name === workspaceSessionCookie);
    const privateRequest = () =>
      request.get(`${apiOrigin}${privateSessionPath}`, {
        headers: { authorization: `Bearer ${session?.value}` },
      });
    expect((await privateRequest()).status()).toBe(204);
    try {
      await setClerkSessionStatus(request, "unavailable");
      expect((await privateRequest()).status()).toBe(401);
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
