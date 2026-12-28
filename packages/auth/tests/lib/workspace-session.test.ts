import { expect, test } from "vitest";
import { createWorkspaceAuth, workspaceSessionTiming } from "../../index.ts";
import { approvedClerkToken, frontendClerkToken, verifyClerkFixture } from "../../../../tests/fakes/clerk.ts";

const unexpected = () => Promise.reject(new Error("Unexpected principal resolution or exchange"));

test("only verified bearer sessions pass the shared workspace guard", async () => {
  const auth = createWorkspaceAuth({
    check: verifyClerkFixture,
    verify: unexpected,
    exchange: unexpected,
    renew: unexpected,
    revoke: verifyClerkFixture,
    revokeAll: verifyClerkFixture,
  });
  expect(await auth.check(`Bearer ${approvedClerkToken}`)).toBe(true);
  expect(await auth.check(`Basic ${approvedClerkToken}`)).toBe(false);
  expect(await auth.check("Bearer invalid")).toBe(false);
  expect(await auth.check(undefined)).toBe(false);
  expect(await auth.revoke(`Bearer ${approvedClerkToken}`)).toBe(true);
  expect(await auth.revoke(`Basic ${approvedClerkToken}`)).toBe(false);
  expect(await auth.revoke("Bearer invalid")).toBe(false);
  expect(await auth.revoke(undefined)).toBe(false);
  expect(await auth.revokeAll(`Bearer ${approvedClerkToken}`)).toBe(true);
  expect(await auth.revokeAll(`Basic ${approvedClerkToken}`)).toBe(false);
  expect(await auth.revokeAll("Bearer invalid")).toBe(false);
  expect(await auth.revokeAll(undefined)).toBe(false);
});

test("an exchange and renewal grant only a cookie-safe token", async () => {
  const grant = (token: string) => () => Promise.resolve({ token, maxAgeSeconds: 60 });
  const renewGrant = (token: string) => () =>
    Promise.resolve({ token, expiresAt: "2026-12-28T18:00:00.000Z", maxAgeSeconds: 60 });
  const exchange = (token: string) =>
    createWorkspaceAuth({
      check: verifyClerkFixture,
      verify: unexpected,
      exchange: grant(token),
      renew: renewGrant(token),
      revoke: unexpected,
      revokeAll: unexpected,
    });
  expect(await exchange(approvedClerkToken).exchange(`Bearer ${approvedClerkToken}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 60,
  });
  expect(await exchange("unsafe; Path=/").exchange(`Bearer ${approvedClerkToken}`)).toBeUndefined();
  expect(await exchange(approvedClerkToken).exchange(undefined)).toBeUndefined();
  expect(await exchange(approvedClerkToken).renew(`Bearer ${approvedClerkToken}`)).toEqual({
    token: approvedClerkToken,
    expiresAt: "2026-12-28T18:00:00.000Z",
    maxAgeSeconds: 60,
  });
  expect(await exchange("unsafe; Path=/").renew(`Bearer ${approvedClerkToken}`)).toBeUndefined();
  expect(await exchange(approvedClerkToken).renew(undefined)).toBeUndefined();
});

test("reads JWT timing hints for renewal scheduling without trusting malformed tokens", () => {
  const iat = 1_798_452_000;
  const exp = iat + 3_600;
  const token = frontendClerkToken("https://app.example.test", "hint", "user_hint", { iat, exp });
  expect(workspaceSessionTiming(`Bearer ${token}`, (iat + 2_000) * 1_000)).toEqual({
    remainingSeconds: 1_600,
    lifetimeSeconds: 3_600,
  });
  expect(workspaceSessionTiming(`Bearer ${approvedClerkToken}`, iat * 1_000)).toBeUndefined();
  expect(workspaceSessionTiming("Bearer a.not-json.c", iat * 1_000)).toBeUndefined();
  const inverted = frontendClerkToken("https://app.example.test", "bad", "user_bad", { iat: exp, exp: iat });
  expect(workspaceSessionTiming(`Bearer ${inverted}`, iat * 1_000)).toBeUndefined();
});
