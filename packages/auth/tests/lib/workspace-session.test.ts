import { expect, test } from "vitest";
import { createWorkspaceAuth } from "../../index.ts";
import { approvedClerkToken, verifyClerkFixture } from "../../../../tests/fakes/clerk.ts";

test("only verified bearer sessions pass the shared workspace guard", async () => {
  const authenticate = createWorkspaceAuth(verifyClerkFixture);
  expect(await authenticate(`Bearer ${approvedClerkToken}`)).toBe(true);
  expect(await authenticate(`Basic ${approvedClerkToken}`)).toBe(false);
  expect(await authenticate("Bearer invalid")).toBe(false);
  expect(await authenticate(undefined)).toBe(false);
});
