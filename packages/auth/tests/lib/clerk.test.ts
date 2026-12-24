import { expect, test } from "vitest";
import { approvedClerkToken, clerkFixture } from "../../../../tests/fakes/clerk.ts";
import { createClerkSessionProvider, createClerkWorkspaceAuth } from "../../index.ts";

const origin = "https://app.example.test";

test("rejects malformed credentials before contacting Clerk", async () => {
  const { options } = clerkFixture(origin);
  const provider = createClerkSessionProvider({
    ...options,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure() {
      throw new Error("Unexpected Clerk request");
    },
  });
  expect(await createClerkWorkspaceAuth(options, provider)("Bearer invalid-token")).toBe(false);
});

test("requires Clerk claims for the workspace and an active session for the same user", async () => {
  const active = clerkFixture(origin);
  const revoked = clerkFixture(origin, "revoked");
  const otherOrigin = clerkFixture("https://other.example.test");
  const authorization = `Bearer ${approvedClerkToken}`;
  expect(await createClerkWorkspaceAuth(active.options, active.provider)(authorization)).toBe(true);
  expect(await createClerkWorkspaceAuth(revoked.options, revoked.provider)(authorization)).toBe(false);
  expect(await createClerkWorkspaceAuth(active.options, otherOrigin.provider)(authorization)).toBe(false);
});
