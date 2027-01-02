import { workspaceSessionCookie } from "@acme/auth";
import { localStack as local } from "@acme/local-stack";
import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";
import { approvedClerkToken } from "../../../tests/fakes/clerk.ts";
import { clerkFrontendApiOrigin, createClerkFrontendApi } from "../../../tests/fakes/clerk-frontend-api.ts";
import { workspaceOrigin } from "../../../tests/playwright/workspace.ts";

export type FrontendApi = ReturnType<typeof createClerkFrontendApi> & { hold(route: string): () => void };

export function expectNoRegistration(frontendApi: FrontendApi) {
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

export const test = base.extend<{ frontendApi: FrontendApi }>({
  baseURL: workspaceOrigin,
  frontendApi: async ({ context }, provide) => {
    await provide(await routeFrontendApi(context));
  },
});

export async function requestCode(page: Page, email: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
}

export async function enterCode(page: Page, code: string) {
  await page.getByLabel("Verification code").fill(code);
  await page.getByLabel("Verification code").press("Enter");
}

export async function signInAtBilling(page: Page, email: string, code: string) {
  await page.goto("/app/billing");
  await requestCode(page, email);
  await enterCode(page, code);
  await expect(page).toHaveURL(workspaceOrigin + "/app/billing");
}

export async function expectIsolatedSession(context: BrowserContext, frontendApi: FrontendApi) {
  const workspaceCookies = await context.cookies(workspaceOrigin);
  expect(workspaceCookies.find(({ name }) => name === workspaceSessionCookie)).toMatchObject({
    value: approvedClerkToken,
    domain: local.workspaceHost,
    httpOnly: true,
    sameSite: "Lax",
  });
  expect(workspaceCookies.filter(({ name }) => name.startsWith("__session"))).toEqual([]);
  const publicHosts = [
    `http://${local.siteHost}:${local.ports.site}`,
    `http://${local.guestHost}:${local.ports.site}`,
    `http://${local.host}:${local.ports.api}`,
  ];
  expect((await context.cookies(publicHosts)).map(({ name }) => name)).not.toContain(workspaceSessionCookie);
  expect(frontendApi.calls.filter((call) => call === "POST /v1/client/sign_ins")).toHaveLength(1);
  expectNoRegistration(frontendApi);
}
