import { expect, test } from "vitest";
import {
  approvedClerkToken,
  clerkFixture,
  clerkFixtureProvider,
  fixedClerkClock,
  fixtureSessionIssuedAt,
  verifyClerkFixture,
} from "./clerk.ts";

test("the offline provider only recognizes its approved fixture", async () => {
  expect(await verifyClerkFixture(approvedClerkToken)).toBe(true);
  expect(await verifyClerkFixture("another-session")).toBe(false);
});

test("supports configurable exp, iat, fixed clock, and session revocation", async () => {
  const iat = Date.parse("2026-12-28T10:00:00.000Z") / 1_000;
  const exp = iat + 300;
  const now = fixedClerkClock("2026-12-28T10:02:00.000Z");
  const first = clerkFixture("https://app.example.test", "active", "one", "user_one", undefined, {
    iat,
    exp,
    now,
  });
  const second = clerkFixture("https://app.example.test", "unavailable", "two", "user_two");
  expect(second.iat).toBe(Date.parse(fixtureSessionIssuedAt) / 1_000);
  expect(first.now().toISOString()).toBe("2026-12-28T10:02:00.000Z");
  expect(await first.provider.verify(first.browserToken)).toMatchObject({ iat, exp, sid: "sess_one" });
  expect(await first.provider.verify(first.workspaceToken)).toMatchObject({ iat, exp, sid: "sess_one" });

  const combined = clerkFixtureProvider(first, second);
  expect(await combined.session("sess_one")).toEqual({ status: "active", user_id: "user_one" });
  expect(await combined.revoke("sess_two")).toBeUndefined();
  expect(await combined.revoke("sess_one")).toEqual({ status: "revoked", user_id: "user_one" });
  expect(first.revoked).toEqual(["sess_one"]);
  expect(await combined.session("sess_one")).toEqual({ status: "revoked", user_id: "user_one" });
  expect(await combined.mint("sess_one", 60)).toBeUndefined();
});
