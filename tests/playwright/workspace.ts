import { workspaceSessionCookie } from "@acme/auth";
import { defaultPublicContent } from "@acme/config";
import { expect, test as base, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { localStack } from "@acme/local-stack";
import { approvedClerkToken } from "../fakes/clerk.ts";

export const workspaceOrigin = `http://${localStack.workspaceHost}:${localStack.ports.web}`;
/** The workspace server by address, for requests that Node sends: it resolves no `*.localhost` name on Windows. */
export const workspaceListener = `http://${localStack.host}:${localStack.ports.web}`;
export { expect };

export const workspaceStorageState = {
  origins: [],
  cookies: [
    {
      name: workspaceSessionCookie,
      value: approvedClerkToken,
      domain: localStack.workspaceHost,
      path: "/",
      expires: -1,
      httpOnly: true,
      secure: false,
      sameSite: "Lax" as const,
    },
  ],
};

export const test = base.extend({ baseURL: workspaceOrigin, storageState: workspaceStorageState });

export function staffSessionToken(): string {
  const token = process.env["SLIDES_E2E_STAFF_TOKEN"];
  if (!token) throw new Error("Missing SLIDES_E2E_STAFF_TOKEN from Playwright setup.");
  return token;
}

export function staffWithoutHistorySessionToken(): string {
  const token = process.env["SLIDES_E2E_STAFF_NO_HISTORY_TOKEN"];
  if (!token) throw new Error("Missing SLIDES_E2E_STAFF_NO_HISTORY_TOKEN from Playwright setup.");
  return token;
}

export async function setClerkSessionStatus(
  request: APIRequestContext,
  status: "active" | "revoked" | "unavailable",
) {
  const operatorToken = process.env["SLIDES_E2E_OPERATOR_TOKEN"];
  const response = await request.post(
    `http://${localStack.host}:${localStack.ports.api}/__fixture/clerk/session`,
    {
      data: JSON.stringify(status),
      headers: { authorization: `Bearer ${operatorToken}`, "content-type": "application/json" },
    },
  );
  expect(response.status()).toBe(204);
}

export async function payFakeDodoSession(request: APIRequestContext, sessionId: string) {
  const operatorToken = process.env["SLIDES_E2E_OPERATOR_TOKEN"];
  if (!operatorToken) throw new Error("Missing SLIDES_E2E_OPERATOR_TOKEN from Playwright setup.");
  const response = await request.post(`http://${localStack.host}:${localStack.ports.api}/__fixture/dodo/pay`, {
    data: { sessionId },
    headers: { authorization: `Bearer ${operatorToken}` },
  });
  expect(response.status()).toBe(204);
}

/** The signed-in header after the product name, in keyboard order. */
export function workspaceHeaderActions(page: Page): Locator[] {
  const header = page.getByRole("banner");
  const { navigation } = defaultPublicContent;
  const links = [
    navigation.publicSiteLabel,
    navigation.helpLabel,
    navigation.preferencesLabel,
    navigation.profileLabel,
    navigation.securityLabel,
    navigation.billingLabel,
  ].map((name) => header.getByRole("link", { name, exact: true }));
  return [
    ...links,
    header.getByRole("button", { name: defaultPublicContent.uiLabels.searchCommands, exact: true }),
    header.getByRole("button", { name: navigation.signOutLabel, exact: true }),
  ];
}
