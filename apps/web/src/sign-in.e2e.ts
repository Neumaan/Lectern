import { workspaceSessionCookie } from "@acme/auth";
import { localStack as local } from "@acme/local-stack";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { approvedClerkToken } from "../../../tests/fakes/clerk.ts";
import {
  approvedTester,
  clerkFrontendApiOrigin,
  createClerkFrontendApi,
  fixtureCodes,
  unreachableTester,
} from "../../../tests/fakes/clerk-frontend-api.ts";
import { workspaceOrigin } from "../../../tests/playwright/workspace.ts";

type FrontendApi = ReturnType<typeof createClerkFrontendApi> & { hold(route: string): () => void };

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
  expect(frontendApi.calls.filter((call) => call.includes("sign_ups"))).toEqual([]);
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

  await requestCode(page, unreachableTester);
  await expect(page.getByRole("alert")).toHaveText("Sign-in is unavailableTry again in a moment.");
  await expect(page).toHaveURL(`${workspaceOrigin}/sign-in`);
  expect(frontendApi.calls.filter((call) => call.includes("sign_ups"))).toEqual([]);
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
