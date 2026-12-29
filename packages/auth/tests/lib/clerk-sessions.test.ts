import { UpstreamFailure } from "@acme/errors";
import { expect, test } from "vitest";
import { clerkFixture, clerkFixtureProvider, fixedClerkClock } from "../../../../tests/fakes/clerk.ts";
import { createClerkWorkspaceAuth, providerSubjectSchema } from "../../index.ts";
import {
  createAuthWithClerkBackend,
  origin,
  providerWithBudget,
  recordClerkRequests,
  registerTestAccounts,
  session,
} from "./clerk-test-helpers.ts";

const accounts = registerTestAccounts();

const sessionStart = Date.parse("2026-12-20T00:00:00.000Z") / 1_000;
const maxAge = 604_800;
const lifetime = 3_600;
const tokenIat = sessionStart + 600_000;
const tokenExp = tokenIat + lifetime;

function buildRenewFixture(suffix: string, subject: string) {
  const fixture = clerkFixture(origin, "active", suffix, subject, undefined, {
    createdAt: sessionStart,
    iat: tokenIat,
    exp: tokenExp,
  });
  const baseOptions = {
    ...fixture.options,
    lifetimeSeconds: lifetime,
    staffLifetimeSeconds: 14_400,
    customerMaxAgeSeconds: maxAge,
  };
  return { fixture, baseOptions };
}

test("renews an active customer session up to customerMaxAgeSeconds, accepting past exp only on renew", async () => {
  const { fixture, baseOptions } = buildRenewFixture("renew", "user_renew");
  const atTokenIat = createClerkWorkspaceAuth(
    { ...baseOptions, now: fixedClerkClock(tokenIat * 1_000) },
    fixture.provider,
    accounts(),
  );
  expect(await atTokenIat.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 4_800,
  });
  await accounts().provision({ provider: "clerk", subject: providerSubjectSchema.parse(fixture.subject) });
  const nowAfterExp = sessionStart + maxAge - 500;
  const afterExp = createClerkWorkspaceAuth(
    { ...baseOptions, now: fixedClerkClock(nowAfterExp * 1_000) },
    fixture.provider,
    accounts(),
  );
  expect(await afterExp.verify(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
  expect(await afterExp.renew(`Bearer ${fixture.workspaceToken}`)).toEqual({
    token: fixture.workspaceToken,
    expiresAt: new Date((nowAfterExp + 500) * 1_000).toISOString(),
    maxAgeSeconds: 500,
  });
  for (const age of [maxAge, maxAge + 1]) {
    const expiredMax = createClerkWorkspaceAuth(
      { ...baseOptions, now: fixedClerkClock((sessionStart + age) * 1_000) },
      fixture.provider,
      accounts(),
    );
    expect(await expiredMax.renew(`Bearer ${fixture.workspaceToken}`)).toEqual({ failure: "max_age_reached" });
  }
  expect(fixture.minted).toEqual([3_600, 500]);
  fixture.setSessionStatus("revoked");
  expect(await afterExp.renew(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
});

test("fails closed on renewal when session start metadata is missing", async () => {
  const { fixture, baseOptions } = buildRenewFixture("nostart", "user_nostart");
  await accounts().provision({ provider: "clerk", subject: providerSubjectSchema.parse(fixture.subject) });
  const noStartProvider = {
    ...fixture.provider,
    verify: (token: string) =>
      token === fixture.workspaceToken
        ? Promise.resolve({
            iss: fixture.options.issuer,
            sid: fixture.sessionId,
            sub: fixture.subject,
            exp: tokenExp,
          })
        : Promise.resolve(undefined),
    session: () => Promise.resolve({ status: "active", user_id: fixture.subject }),
  };
  const auth = createClerkWorkspaceAuth(
    { ...baseOptions, now: fixedClerkClock((sessionStart + 60) * 1_000) },
    noStartProvider,
    accounts(),
  );
  expect(await auth.renew(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
});

test("an unexpired customer token cannot open private data at the absolute session limit", async () => {
  const fixture = clerkFixture(origin, "active", "limit", "user_limit", undefined, {
    createdAt: sessionStart,
    iat: sessionStart + maxAge - 10,
    exp: sessionStart + maxAge + lifetime,
  });
  const account = await accounts().provision({
    provider: "clerk",
    subject: providerSubjectSchema.parse(fixture.subject),
  });
  let now = (sessionStart + maxAge - 1) * 1_000;
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, customerMaxAgeSeconds: maxAge, now: () => new Date(now) },
    fixture.provider,
    accounts(),
  );
  const bearer = `Bearer ${fixture.workspaceToken}`;
  expect(await auth.verify(bearer)).toMatchObject(account);
  now += 1_000;
  expect(await auth.verify(bearer)).toBeUndefined();
  expect(await auth.renew(bearer)).toEqual({ failure: "max_age_reached" });
});

test("staff exchange uses staffLifetimeSeconds and staff sessions never renew", async () => {
  const fixture = clerkFixture(origin, "active", "staffrenew", "user_staffrenew");
  const auth = createClerkWorkspaceAuth(
    {
      ...fixture.options,
      lifetimeSeconds: 28_800,
      staffLifetimeSeconds: 14_400,
      customerMaxAgeSeconds: 604_800,
      isStaff: () => Promise.resolve(true),
      now: fixedClerkClock(fixture.iat * 1_000),
    },
    fixture.provider,
    accounts(),
  );
  expect(await auth.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 14_400,
  });
  expect(await auth.renew(`Bearer ${fixture.workspaceToken}`)).toEqual({ failure: "staff_non_renewable" });
  expect(fixture.minted).toEqual([14_400]);
});

test("revokes a live session via the Clerk Backend API without retrying and rejects replay", async () => {
  const { workspaceToken, provider } = clerkFixture(origin);
  const { harness, requests } = recordClerkRequests([
    Response.json({ status: "active", user_id: "user_fixture" }),
    Response.json({ status: "revoked", user_id: "user_fixture" }),
    Response.json({ status: "revoked", user_id: "user_fixture" }),
  ]);
  const auth = createAuthWithClerkBackend(accounts(), (token) => provider.verify(token));
  harness.install();
  try {
    expect(await auth.revoke(`Bearer ${workspaceToken}`)).toBe(true);
    expect(await auth.check(`Bearer ${workspaceToken}`)).toBe(false);
  } finally {
    harness.restore();
  }
  expect(requests.map((request) => [request.method, request.url])).toEqual([
    ["GET", "https://clerk-api.example.test/v1/sessions/sess_fixture"],
    ["POST", "https://clerk-api.example.test/v1/sessions/sess_fixture/revoke"],
    ["GET", "https://clerk-api.example.test/v1/sessions/sess_fixture"],
  ]);
  const failures: string[] = [];
  const unavailable = recordClerkRequests([new Response("", { status: 503 })]);
  const failingProvider = providerWithBudget({ deadlineMs: 1_500, maxAttempts: 3 }, () => failures.push("revoke"));
  unavailable.harness.install();
  try {
    expect(await failingProvider.revoke("sess_fixture")).toBeUndefined();
  } finally {
    unavailable.harness.restore();
  }
  expect(failures).toEqual(["revoke"]);
});

test("revokes every active session for the user via the Clerk Backend API", async () => {
  const s1 = clerkFixture(origin, "active", "dev1", "user_all");
  const s2 = clerkFixture(origin, "active", "dev2", "user_all");
  const s3 = clerkFixture(origin, "active", "dev3", "user_all");
  const { harness, requests } = recordClerkRequests([
    Response.json({ status: "active", user_id: "user_all" }),
    Response.json({
      data: ["sess_dev1", "sess_dev2", "sess_dev3"].map((id) => ({ id, status: "active", user_id: "user_all" })),
      total_count: 3,
    }),
    Response.json({ status: "revoked", user_id: "user_all" }),
    Response.json({ status: "revoked", user_id: "user_all" }),
    Response.json({ status: "revoked", user_id: "user_all" }),
  ]);
  const auth = createAuthWithClerkBackend(accounts(), (token) => clerkFixtureProvider(s1, s2, s3).verify(token));
  harness.install();
  try {
    expect(await auth.revokeAll(`Bearer ${s1.workspaceToken}`)).toBe(true);
  } finally {
    harness.restore();
  }
  expect(requests.map((r) => [r.method, r.url])).toEqual([
    ["GET", "https://clerk-api.example.test/v1/sessions/sess_dev1"],
    ["GET", "https://clerk-api.example.test/v1/sessions?user_id=user_all&status=active&paginated=true&limit=100"],
    ["POST", "https://clerk-api.example.test/v1/sessions/sess_dev1/revoke"],
    ["POST", "https://clerk-api.example.test/v1/sessions/sess_dev2/revoke"],
    ["POST", "https://clerk-api.example.test/v1/sessions/sess_dev3/revoke"],
  ]);
});

const listSessions = (rows: { id: string; user_id: string }[]) => () =>
  Promise.resolve({ data: rows.map((row) => ({ ...row, status: "active" })), total_count: rows.length });

test("revokeAll fails instead of reporting success on cross-user listings and partial failures", async () => {
  const cross = clerkFixture(origin, "active", "cross", "user_cross");
  const crossAuth = createClerkWorkspaceAuth(
    { ...cross.options, ...session, now: cross.now },
    {
      ...cross.provider,
      sessionsForUser: listSessions([
        { id: cross.sessionId, user_id: "user_cross" },
        { id: "sess_intruder", user_id: "user_other" },
      ]),
    },
    accounts(),
  );
  await expect(crossAuth.revokeAll(`Bearer ${cross.workspaceToken}`)).rejects.toThrow(UpstreamFailure);
  expect(cross.revoked).toEqual([]);
  const [a1, a2, a3] = [
    clerkFixture(origin, "active", "p1", "user_partial"),
    clerkFixture(origin, "unavailable", "p2", "user_partial"),
    clerkFixture(origin, "active", "p3", "user_partial"),
  ];
  const partialAuth = createClerkWorkspaceAuth(
    { ...a1.options, ...session, now: a1.now },
    {
      ...clerkFixtureProvider(a1, a2, a3),
      sessionsForUser: listSessions([a1, a2, a3].map((f) => ({ id: f.sessionId, user_id: "user_partial" }))),
    },
    accounts(),
  );
  await expect(partialAuth.revokeAll(`Bearer ${a1.workspaceToken}`)).rejects.toThrow(UpstreamFailure);
  expect([a1.revoked, a2.revoked, a3.revoked]).toEqual([["sess_p1"], [], ["sess_p3"]]);
});

test("revokeAll also ends the current session when the provider's list leaves it out", async () => {
  const current = clerkFixture(origin, "active", "unlisted", "user_unlisted");
  const other = clerkFixture(origin, "active", "listed", "user_unlisted");
  const provider = {
    ...clerkFixtureProvider(current, other),
    sessionsForUser: listSessions([{ id: other.sessionId, user_id: "user_unlisted" }]),
  };
  const options = { ...current.options, ...session, now: current.now };
  const bearer = `Bearer ${current.workspaceToken}`;
  expect(await createClerkWorkspaceAuth(options, provider, accounts()).revokeAll(bearer)).toBe(true);
  expect([other.revoked, current.revoked]).toEqual([["sess_listed"], ["sess_unlisted"]]);
  const again = clerkFixture(origin, "active", "stuck", "user_stuck");
  const stuck = { ...again.provider, sessionsForUser: listSessions([]), revoke: () => Promise.resolve(undefined) };
  const stuckAuth = createClerkWorkspaceAuth({ ...again.options, ...session, now: again.now }, stuck, accounts());
  await expect(stuckAuth.revokeAll(`Bearer ${again.workspaceToken}`)).rejects.toThrow(UpstreamFailure);
});

test("a session the provider no longer has counts as ended, and a failed revoke is an outage", async () => {
  const fixture = clerkFixture(origin, "active", "gone", "user_gone");
  const authWith = (revoke: () => Promise<unknown>) =>
    createClerkWorkspaceAuth(
      { ...fixture.options, ...session, now: fixture.now },
      { ...fixture.provider, revoke },
      accounts(),
    );
  const bearer = `Bearer ${fixture.workspaceToken}`;
  expect(await authWith(() => Promise.resolve(null)).revoke(bearer)).toBe(true);
  await expect(authWith(() => Promise.resolve(undefined)).revoke(bearer)).rejects.toThrow(UpstreamFailure);
});
