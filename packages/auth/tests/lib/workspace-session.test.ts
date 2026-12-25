import { expect, test } from "vitest";
import { createWorkspaceAuth } from "../../index.ts";
import { approvedClerkToken, verifyClerkFixture } from "../../../../tests/fakes/clerk.ts";

const unexpectedExchange = () => Promise.reject(new Error("Unexpected exchange"));

test("only verified bearer sessions pass the shared workspace guard", async () => {
  const auth = createWorkspaceAuth({ verify: verifyClerkFixture, exchange: unexpectedExchange });
  expect(await auth.verify(`Bearer ${approvedClerkToken}`)).toBe(true);
  expect(await auth.verify(`Basic ${approvedClerkToken}`)).toBe(false);
  expect(await auth.verify("Bearer invalid")).toBe(false);
  expect(await auth.verify(undefined)).toBe(false);
});

test("an exchange grants only a cookie-safe token", async () => {
  const grant = (token: string) => () => Promise.resolve({ token, maxAgeSeconds: 60 });
  const exchange = (token: string) => createWorkspaceAuth({ verify: verifyClerkFixture, exchange: grant(token) });
  expect(await exchange(approvedClerkToken).exchange(`Bearer ${approvedClerkToken}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 60,
  });
  expect(await exchange("unsafe; Path=/").exchange(`Bearer ${approvedClerkToken}`)).toBeUndefined();
  expect(await exchange(approvedClerkToken).exchange(undefined)).toBeUndefined();
});
