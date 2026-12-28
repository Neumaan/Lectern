import { expect, test } from "vitest";
import { createWorkspaceAuth } from "../../index.ts";
import { approvedClerkToken, verifyClerkFixture } from "../../../../tests/fakes/clerk.ts";

const unexpected = () => Promise.reject(new Error("Unexpected principal resolution or exchange"));

test("only verified bearer sessions pass the shared workspace guard", async () => {
  const auth = createWorkspaceAuth({
    check: verifyClerkFixture,
    verify: unexpected,
    exchange: unexpected,
    revoke: verifyClerkFixture,
  });
  expect(await auth.check(`Bearer ${approvedClerkToken}`)).toBe(true);
  expect(await auth.check(`Basic ${approvedClerkToken}`)).toBe(false);
  expect(await auth.check("Bearer invalid")).toBe(false);
  expect(await auth.check(undefined)).toBe(false);
  expect(await auth.revoke(`Bearer ${approvedClerkToken}`)).toBe(true);
  expect(await auth.revoke(`Basic ${approvedClerkToken}`)).toBe(false);
  expect(await auth.revoke("Bearer invalid")).toBe(false);
  expect(await auth.revoke(undefined)).toBe(false);
});

test("an exchange grants only a cookie-safe token", async () => {
  const grant = (token: string) => () => Promise.resolve({ token, maxAgeSeconds: 60 });
  const exchange = (token: string) =>
    createWorkspaceAuth({
      check: verifyClerkFixture,
      verify: unexpected,
      exchange: grant(token),
      revoke: unexpected,
    });
  expect(await exchange(approvedClerkToken).exchange(`Bearer ${approvedClerkToken}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 60,
  });
  expect(await exchange("unsafe; Path=/").exchange(`Bearer ${approvedClerkToken}`)).toBeUndefined();
  expect(await exchange(approvedClerkToken).exchange(undefined)).toBeUndefined();
});
