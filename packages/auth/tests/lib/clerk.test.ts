import { expect, test } from "vitest";
import { createClerkWorkspaceAuth } from "../../index.ts";

test("rejects invalid credentials before contacting Clerk", async () => {
  const verify = createClerkWorkspaceAuth({
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    issuer: "https://clerk.example.test",
    workspaceOrigin: "https://app.example.test",
    onProviderFailure() {
      throw new Error("Unexpected Clerk request");
    },
  });
  expect(await verify("Bearer invalid-token")).toBe(false);
});
