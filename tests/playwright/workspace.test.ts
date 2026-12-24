import { expect, test } from "vitest";
import { localStack } from "@acme/local-stack";
import { workspaceOrigin, workspaceStorageState } from "./workspace.ts";

test("keeps the offline session on the workspace host", () => {
  expect(new URL(workspaceOrigin).hostname).toBe(localStack.workspaceHost);
  expect(workspaceStorageState.cookies.map(({ domain, httpOnly }) => ({ domain, httpOnly }))).toEqual([
    { domain: localStack.workspaceHost, httpOnly: true },
  ]);
});
