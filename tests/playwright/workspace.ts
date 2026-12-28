import { workspaceSessionCookie } from "@acme/auth";
import { expect, test as base, type APIRequestContext } from "@playwright/test";
import { localStack } from "@acme/local-stack";
import { approvedClerkToken } from "../fakes/clerk.ts";

export const workspaceOrigin = `http://${localStack.workspaceHost}:${localStack.ports.web}`;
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
