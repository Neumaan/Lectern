import { expect, test } from "vitest";
import { clerkFixture } from "../../../../tests/fakes/clerk.ts";
import {
  createAuthWithClerkBackend,
  origin,
  providerWithBudget,
  recordClerkRequests,
  registerTestAccounts,
} from "./clerk-test-helpers.ts";

const accounts = registerTestAccounts();

const userJson = (id: string, emails: object[], primaryId: string) => ({
  id,
  primary_email_address_id: primaryId,
  email_addresses: emails,
  external_accounts: [],
});

const oldEmail = { id: "idn_old", email_address: "old@example.test", verification: { status: "verified" } };
const pending = { id: "idn_new", email_address: "new@example.test", verification: { status: "unverified" } };
const verified = { id: "idn_new", email_address: "new@example.test", verification: { status: "verified" } };
const codeExpiry = Date.parse("2100-01-01T00:00:00Z");

/** The body that Clerk's prepare and attempt endpoints return: the verification itself, not the address. */
const verification = (status: string, id = "ver_first") =>
  Response.json({
    object: "verification_email_code",
    id,
    status,
    strategy: "email_code",
    attempts: status === "unverified" ? 0 : 1,
    expire_at: codeExpiry,
    channel: null,
  });
const active = (userId: string) => Response.json({ status: "active", user_id: userId });

type Clerk = ReturnType<typeof recordClerkRequests>;

/** Runs `flow` while the recorded answers stand in for Clerk. */
async function against({ harness }: Clerk, flow: () => Promise<void>) {
  harness.install();
  try {
    await flow();
  } finally {
    harness.restore();
  }
}

/** One verification code step of the pending address, answered with `status`. */
const codeStep = (user: string, status: string) => [
  active(user),
  Response.json(userJson(user, [oldEmail, pending], "idn_old")),
  verification(status),
];

/** Clerk removes the old address and returns the profile that holds only the new one. */
const removeOldEmail = (user: string) => [
  Response.json({ deleted: true, id: "idn_old" }),
  Response.json(userJson(user, [verified], "idn_new")),
];

const writes = ({ requests }: Clerk) =>
  requests.filter((r) => r.method !== "GET").map((r) => [r.method, r.url.replace(/^.*\/email_addresses/u, "")]);

function emailChangeResponses() {
  const user = "user_email_change";
  return [
    active(user),
    Response.json(userJson(user, [oldEmail], "idn_old")),
    Response.json(pending),
    verification("unverified"),
    ...codeStep(user, "unverified"),
    ...codeStep(user, "expired"),
    ...codeStep(user, "verified"),
    Response.json({ ...verified, primary: true }),
    ...removeOldEmail(user),
  ];
}

test("runs the full Clerk Backend API email change flow and maps verification errors", async () => {
  const clerk = recordClerkRequests(emailChangeResponses());
  const fixture = clerkFixture(origin, "active", "emailchg", "user_email_change");
  const auth = createAuthWithClerkBackend(accounts(), (token) => fixture.provider.verify(token));
  const bearer = `Bearer ${fixture.workspaceToken}`;
  const complete = (code: string) => auth.completeEmailChange(bearer, "new@example.test", code);
  await against(clerk, async () => {
    expect(await auth.startEmailChange(bearer, "  New@Example.test  ")).toEqual({
      kind: "verification-sent",
      email: "new@example.test",
    });
    expect(await complete("000000")).toEqual({ kind: "incorrect" });
    expect(await complete("111111")).toEqual({ kind: "expired" });
    const done = await complete("424242");
    expect(done).toEqual({
      kind: "updated",
      profile: { email: "new@example.test", avatarUrl: null, linkedMethods: ["email"], googleName: null },
    });
    for (const secret of ["idn_new", "idn_old", "ver_first", "user_email_change"]) {
      expect(JSON.stringify(done)).not.toContain(secret);
    }
  });
  const attempts = clerk.requests.filter((r) => r.url.endsWith("/attempt_verification")).map((r) => r.body);
  expect(attempts).toEqual(["000000", "111111", "424242"].map((code) => ({ verification_id: "ver_first", code })));
  expect(clerk.requests[0]?.url).toMatch(/^https:\/\/clerk-api\.example\.test\/v1\//u);
  expect(writes(clerk)).toEqual([
    ["POST", ""],
    ["POST", "/idn_new/prepare_verification"],
    ["POST", "/idn_new/attempt_verification"],
    ["POST", "/idn_new/attempt_verification"],
    ["POST", "/idn_new/attempt_verification"],
    ["PATCH", "/idn_new"],
    ["DELETE", "/idn_old"],
  ]);
});

test("reports provider failure for a malformed 2xx mutation reply", async () => {
  const failures: string[] = [];
  const provider = providerWithBudget({ deadlineMs: 1_500, maxAttempts: 1 }, () => failures.push("bad-json"));
  await against(recordClerkRequests([new Response("not-json", { status: 200 })]), async () => {
    expect(await provider.prepareEmailVerification?.("idn_new")).toEqual({ ok: false, reason: "unavailable" });
  });
  expect(failures).toEqual(["bad-json"]);
});

/** Starts a change whose first completion Clerk interrupts, then retries it until it finishes. */
async function interruptThenRetry(auth: ReturnType<typeof createAuthWithClerkBackend>, bearer: string) {
  expect(await auth.startEmailChange(bearer, "new@example.test")).toMatchObject({ kind: "verification-sent" });
  expect(await auth.completeEmailChange(bearer, "new@example.test", "424242")).toEqual({ kind: "unavailable" });
  expect(await auth.completeEmailChange(bearer, "new@example.test", "424242")).toMatchObject({
    kind: "updated",
    profile: { email: "new@example.test" },
  });
}

test("notifies a cleanup failure after the new address became primary, and the retry removes the old one", async () => {
  const user = "user_cleanup";
  const failures: string[] = [];
  const cleanupFailures: string[] = [];
  const fixture = clerkFixture(origin, "active", "cleanup", user);
  const auth = createAuthWithClerkBackend(accounts(), (token) => fixture.provider.verify(token), {
    onProviderFailure: () => failures.push("delete"),
    onEmailCleanupFailure: () => cleanupFailures.push("old-primary"),
  });
  const clerk = recordClerkRequests([
    ...codeStep(user, "unverified"),
    ...codeStep(user, "verified"),
    Response.json({ id: "idn_new", primary: true }),
    new Response("", { status: 500 }),
    // The retry finds the new address already primary, so it only removes the old one.
    active(user),
    Response.json(userJson(user, [oldEmail, verified], "idn_new")),
    ...removeOldEmail(user),
  ]);
  await against(clerk, () => interruptThenRetry(auth, `Bearer ${fixture.workspaceToken}`));
  expect([cleanupFailures, failures]).toEqual([["old-primary"], ["delete"]]);
});

/** An account whose new address is verified but not yet primary. */
function halfwayAccount(name: string) {
  const user = `user_${name}`;
  const fixture = clerkFixture(origin, "active", name, user);
  return {
    user,
    bearer: `Bearer ${fixture.workspaceToken}`,
    verify: (token: string) => fixture.provider.verify(token),
    halfway: () => [active(user), Response.json(userJson(user, [oldEmail, verified], "idn_old"))],
  };
}

test("a change that stopped after verification resumes with the same code", async () => {
  const { user, bearer, verify, halfway } = halfwayAccount("resume");
  const auth = createAuthWithClerkBackend(accounts(), verify, { onProviderFailure: () => undefined });
  const clerk = recordClerkRequests([
    ...codeStep(user, "unverified"),
    ...codeStep(user, "verified"),
    new Response("", { status: 500 }),
    ...halfway(),
    Response.json({ errors: [{ code: "verification_already_verified" }] }, { status: 400 }),
    Response.json({ ...verified, primary: true }),
    ...removeOldEmail(user),
  ]);
  await against(clerk, () => interruptThenRetry(auth, bearer));
  expect(writes(clerk).slice(-2)).toEqual([
    ["PATCH", "/idn_new"],
    ["DELETE", "/idn_old"],
  ]);
});

test("a restarted API knows no sent code, so it asks for a new one instead of calling Clerk without an ID", async () => {
  const { user, bearer, verify, halfway } = halfwayAccount("restart");
  const auth = createAuthWithClerkBackend(accounts(), verify);
  const clerk = recordClerkRequests([
    ...halfway(),
    ...halfway(),
    verification("unverified", "ver_second"),
    active(user),
    Response.json(userJson(user, [verified], "idn_new")),
  ]);
  await against(clerk, async () => {
    expect(await auth.completeEmailChange(bearer, "new@example.test", "424242")).toEqual({ kind: "expired" });
    expect(await auth.startEmailChange(bearer, "new@example.test")).toMatchObject({ kind: "verification-sent" });
    expect(await auth.startEmailChange(bearer, "new@example.test")).toEqual({ kind: "rejected" });
  });
  expect(writes(clerk)).toEqual([["POST", "/idn_new/prepare_verification"]]);
});

const clerkError = (status: number, code: string) => Response.json({ errors: [{ code }] }, { status });

test("tells a refused address or code from a Clerk outage, and reports only the outage", async () => {
  const failures: string[] = [];
  const provider = providerWithBudget({ deadlineMs: 1_500, maxAttempts: 1 }, () => failures.push("outage"));
  const create = () => provider.createEmailAddress?.("user_refused", "taken@example.test");
  const prepare = () => provider.prepareEmailVerification?.("idn_new");
  const attempt = () => provider.attemptEmailVerification?.("idn_new", "424242");
  const answers = [
    clerkError(422, "form_identifier_exists"),
    clerkError(422, "form_param_invalid"),
    verification("unverified"),
    clerkError(422, "form_code_incorrect"),
    clerkError(422, "verification_expired"),
  ];
  await against(recordClerkRequests(answers), async () => {
    expect(await create()).toEqual({ ok: false, reason: "rejected" });
    expect(await prepare()).toEqual({ ok: false, reason: "rejected" });
    expect(await prepare()).toEqual({ ok: true });
    expect([await attempt(), await attempt()]).toEqual(["incorrect", "expired"]);
  });
  expect(failures).toEqual([]);
  const outage = () => new Response("", { status: 503 });
  await against(recordClerkRequests([outage(), outage(), outage()]), async () => {
    expect(await create()).toEqual({ ok: false, reason: "unavailable" });
    expect(await prepare()).toEqual({ ok: false, reason: "unavailable" });
    expect(await attempt()).toBe("unavailable");
  });
  expect(failures).toEqual(["outage", "outage", "outage"]);
});

test("an address Clerk refuses is rejected before any code is sent", async () => {
  const user = "user_taken";
  const fixture = clerkFixture(origin, "active", "taken", user);
  const auth = createAuthWithClerkBackend(accounts(), (token) => fixture.provider.verify(token));
  const clerk = recordClerkRequests([
    active(user),
    Response.json(userJson(user, [oldEmail], "idn_old")),
    clerkError(422, "form_identifier_exists"),
  ]);
  await against(clerk, async () => {
    expect(await auth.startEmailChange(`Bearer ${fixture.workspaceToken}`, "taken@example.test")).toEqual({
      kind: "rejected",
    });
  });
  expect(writes(clerk)).toEqual([["POST", ""]]);
});
