import { expect, test } from "vitest";
import { clerkBrowserFixture } from "../../../../tests/fakes/clerk-browser.ts";
import { createClerkEmailChallenge } from "../../index.ts";

function challenge(options?: Parameters<typeof clerkBrowserFixture>[0]) {
  const fixture = clerkBrowserFixture(options);
  let loads = 0;
  return {
    fixture,
    loads: () => loads,
    challenge: createClerkEmailChallenge("pk_test_fixture", { deadlineMs: 1500 }, () => {
      loads += 1;
      return Promise.resolve(fixture.clerk);
    }),
  };
}

test("sends an email code only to an approved tester and never registers anyone", async () => {
  const { challenge: email, fixture, loads } = challenge();
  expect(await email.start("someone@lectern.test")).toBe("not-approved");
  expect(await email.start("offline@lectern.test")).toBe("unavailable");
  expect(await email.start("tester@lectern.test")).toBe("code-sent");
  expect(fixture.calls).toEqual([
    "create:email_code:someone@lectern.test",
    "create:email_code:offline@lectern.test",
    "create:email_code:tester@lectern.test",
  ]);
  expect(loads()).toBe(1);
});

test("maps each code outcome and resends through the same email factor", async () => {
  const { challenge: email, fixture } = challenge();
  expect(await email.verify("424242")).toEqual({ kind: "unavailable" });
  expect(await email.resend()).toBe("unavailable");
  await email.start("tester@lectern.test");
  expect(await email.verify("000000")).toEqual({ kind: "incorrect" });
  expect(await email.verify("111111")).toEqual({ kind: "expired" });
  expect(await email.verify("999999")).toEqual({ kind: "unavailable" });
  expect(await email.verify("202020")).toEqual({ kind: "unavailable" });
  expect(await email.resend()).toBe("code-sent");
  expect(await email.verify("424242")).toEqual({ kind: "signed-in", sessionToken: "browser-session" });
  expect(fixture.calls.slice(-3)).toEqual([
    "prepare:email_code:idn_fixture",
    "attempt:424242",
    "activate:sess_fixture",
  ]);
});

test("a new attempt first ends the provider session a failed workspace handoff left behind", async () => {
  const { challenge: email, fixture } = challenge();
  await email.start("tester@lectern.test");
  expect(await email.verify("424242")).toEqual({ kind: "signed-in", sessionToken: "browser-session" });
  expect(await email.start("tester@lectern.test")).toBe("code-sent");
  expect(fixture.calls.slice(-3)).toEqual([
    "activate:sess_fixture",
    "sign-out:sess_fixture",
    "create:email_code:tester@lectern.test",
  ]);
});

test("a completed challenge without a session token does not sign in", async () => {
  const { challenge: email } = challenge({ token: null });
  await email.start("tester@lectern.test");
  expect(await email.verify("424242")).toEqual({ kind: "unavailable" });
});

test("a failed client load reports the provider as unavailable and retries on the next attempt", async () => {
  const fixture = clerkBrowserFixture();
  let loads = 0;
  const email = createClerkEmailChallenge("pk_test_fixture", { deadlineMs: 1500 }, () => {
    loads += 1;
    return loads === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(fixture.clerk);
  });
  expect(await email.start("tester@lectern.test")).toBe("unavailable");
  expect(await email.start("tester@lectern.test")).toBe("code-sent");
  expect(loads).toBe(2);
});

test("a staff code moves to the second factor, which accepts an authenticator or unspent backup code", async () => {
  const { challenge: email, fixture } = challenge();
  await email.start("tester@lectern.test");
  const result = await email.verify("303030");
  if (result.kind !== "second-factor") throw new Error(`Expected the second-factor step, got ${result.kind}.`);
  const staff = result.secondFactor;
  expect(staff.backupCodes).toBe(true);
  expect(await staff.verify("authenticator", "000000")).toEqual({ kind: "incorrect" });
  expect(await staff.verify("authenticator", "999999")).toEqual({ kind: "unavailable" });
  expect(await staff.verify("backup-code", "k7m2p9qa")).toEqual({
    kind: "signed-in",
    sessionToken: "browser-session",
  });
  expect(await staff.verify("backup-code", "k7m2p9qa")).toEqual({ kind: "incorrect" });
  expect(fixture.calls.slice(-5)).toEqual([
    "second:totp:000000",
    "second:totp:999999",
    "second:backup_code:k7m2p9qa",
    "activate:sess_staff",
    "second:backup_code:k7m2p9qa",
  ]);
});
