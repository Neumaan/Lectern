import { workspaceSessionCookie } from "@acme/auth";
import { expect, test as base } from "@playwright/test";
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
