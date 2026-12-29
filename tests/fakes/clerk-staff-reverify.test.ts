import { expect, test } from "vitest";
import {
  createStaffReverificationFixture,
  staffReverificationProof,
  staffReverificationSessionId,
} from "./clerk-staff-reverify.ts";

const origin = "http://workspace.localhost:5173";
const current = 1_798_459_200;
const stale = current - 3_600;

const claimsOf = (token: string): unknown => {
  const payload = token.split(".")[1] ?? "";
  return JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
};

test("the browser proof is a Clerk token issued at sign-in, or just now once reverification completes", () => {
  expect(claimsOf(staffReverificationProof(origin, false))).toEqual({
    azp: origin,
    exp: 4_102_444_800,
    iat: stale,
    iss: "https://clerk.lectern.test",
    sid: staffReverificationSessionId,
    sub: "user_staff",
  });
  expect(claimsOf(staffReverificationProof(origin, true))).toMatchObject({ iat: current });
});

test("the staff session signed in an hour ago with two hours left and no recent second factor", () => {
  const { session, now } = createStaffReverificationFixture(origin);
  expect(now().toISOString()).toBe("2026-12-28T12:00:00.000Z");
  expect([session.sessionId, session.subject, session.iat, session.exp]).toEqual([
    "sess_staffreverify",
    "user_staff",
    stale,
    current + 7_200,
  ]);
  expect(session.options).toMatchObject({ issuer: "https://clerk.lectern.test", workspaceOrigin: origin });
});

test("Clerk verifies the fresh proof with a recent first factor and refuses the stale one", async () => {
  const fixture = createStaffReverificationFixture(origin);
  const fresh = staffReverificationProof(origin, true);
  expect(fixture.acceptsToken(fresh)).toBe(true);
  expect(fixture.acceptsToken(staffReverificationProof(origin, false))).toBe(false);
  expect(await fixture.verify(fresh)).toEqual({
    iss: "https://clerk.lectern.test",
    sid: staffReverificationSessionId,
    sub: "user_staff",
    fva: [60, 0],
    iat: current,
    azp: origin,
    exp: current + 60,
  });
});

test("the workspace token is minted only for the session's remaining lifetime and then accepted", async () => {
  const fixture = createStaffReverificationFixture(origin);
  expect(await fixture.mint(3_600)).toBe(undefined);
  const minted = await fixture.mint(7_200);
  expect(minted).toEqual({ jwt: "offline-approved-session-reverified" });
  expect(fixture.acceptsToken(minted?.jwt ?? "")).toBe(true);
  expect(await fixture.verify(minted?.jwt ?? "")).toEqual({
    iss: "https://clerk.lectern.test",
    sid: staffReverificationSessionId,
    sub: "user_staff",
    fva: [60, 0],
    iat: current,
    exp: current + 7_200,
  });
});
