import { UpstreamFailure } from "@acme/errors";
import { generateKeyPairSync, sign } from "node:crypto";
import { expect, test } from "vitest";
import {
  approvedClerkToken,
  clerkFixture,
  clerkFixtureProvider,
  fixedClerkClock,
  frontendClerkToken,
} from "../../../../tests/fakes/clerk.ts";
import { createClerkSessionProvider, createClerkWorkspaceAuth, type AccountDirectory } from "../../index.ts";
import {
  clerkApi,
  createAuthWithClerkBackend,
  origin,
  recordClerkRequests,
  session,
  registerTestAccounts,
} from "./clerk-test-helpers.ts";

const accounts = registerTestAccounts();

test("rejects malformed credentials before contacting Clerk", async () => {
  const { options } = clerkFixture(origin);
  const provider = createClerkSessionProvider({
    ...options,
    ...clerkApi,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure: () => {
      throw new Error("Unexpected Clerk request");
    },
  });
  const auth = createClerkWorkspaceAuth({ ...options, ...session }, provider, accounts());
  expect(await auth.check("Bearer invalid-token")).toBe(false);
  expect(await auth.exchange("Bearer invalid-token")).toBeUndefined();
});

test("requires Clerk claims for the workspace and an active session for the same user", async () => {
  const active = clerkFixture(origin);
  const revoked = clerkFixture(origin, "revoked");
  const other = clerkFixture("https://other.example.test");
  const auth = createClerkWorkspaceAuth({ ...active.options, ...session }, active.provider, accounts());
  expect(await auth.check(`Bearer ${approvedClerkToken}`)).toBe(true);
  expect(await auth.check(`Bearer ${frontendClerkToken(origin)}`)).toBe(true);
  const revokedAuth = createClerkWorkspaceAuth({ ...revoked.options, ...session }, revoked.provider, accounts());
  expect(await revokedAuth.check(`Bearer ${approvedClerkToken}`)).toBe(false);
  const otherAuth = createClerkWorkspaceAuth({ ...active.options, ...session }, other.provider, accounts());
  expect(await otherAuth.check(`Bearer ${frontendClerkToken("https://other.example.test")}`)).toBe(false);
});

async function expectExchangeAndCheck(
  auth: ReturnType<typeof createClerkWorkspaceAuth>,
  tokens: { browser: string; workspace: string },
  expected: { exchanged: unknown; checks: boolean[]; exchangeAfter: boolean },
) {
  expect(await auth.exchange(`Bearer ${tokens.browser}`)).toEqual(expected.exchanged);
  for (const ok of expected.checks) expect(await auth.check(`Bearer ${tokens.workspace}`)).toBe(ok);
  expect(await auth.exchange(`Bearer ${tokens.browser}`)).toBe(
    expected.exchangeAfter ? expected.exchanged : undefined,
  );
}

test("verifies fresh Clerk session status when previously accepted credentials are replayed after revocation", async () => {
  const { browserToken, workspaceToken, provider, now } = clerkFixture(origin);
  const active = { status: "active", user_id: "user_fixture" };
  const revoked = { ...active, status: "revoked" };
  const { harness, requests } = recordClerkRequests([
    Response.json(active),
    Response.json({ jwt: workspaceToken }),
    Response.json(active),
    Response.json(revoked),
    Response.json(revoked),
  ]);
  const auth = createAuthWithClerkBackend(accounts(), (token) => provider.verify(token), { now });
  harness.install();
  try {
    await expectExchangeAndCheck(
      auth,
      { browser: browserToken, workspace: workspaceToken },
      {
        exchanged: { token: workspaceToken, maxAgeSeconds: 604_800 },
        checks: [true, false],
        exchangeAfter: false,
      },
    );
  } finally {
    harness.restore();
  }
  const lookup = {
    url: "https://clerk-api.example.test/v1/sessions/sess_fixture",
    method: "GET",
    body: undefined,
    authorization: "Bearer test-secret-key",
    cacheControl: "no-cache, no-store",
  };
  expect(requests.filter((request) => request.method === "GET")).toEqual([lookup, lookup, lookup, lookup]);
});

test("reapproval requires a new session and leaves pre-ban credentials revoked", async () => {
  const original = clerkFixture(origin);
  const fresh = clerkFixture(origin, "unavailable", "reapproved");
  const auth = createClerkWorkspaceAuth(
    { ...original.options, ...session, now: original.now },
    clerkFixtureProvider(original, fresh),
    accounts(),
  );
  expect(await auth.check(`Bearer ${original.workspaceToken}`)).toBe(true);
  original.setSessionStatus("revoked");
  expect(await auth.check(`Bearer ${original.workspaceToken}`)).toBe(false);
  fresh.setSessionStatus("active");
  expect(await auth.exchange(`Bearer ${fresh.browserToken}`)).toEqual({
    token: fresh.workspaceToken,
    maxAgeSeconds: 604_800,
  });
  expect(await auth.check(`Bearer ${fresh.workspaceToken}`)).toBe(true);
  expect(await auth.check(`Bearer ${original.workspaceToken}`)).toBe(false);
  expect(await auth.exchange(`Bearer ${original.browserToken}`)).toBeUndefined();
});

test("a Clerk outage fails verification, exchange and renewal as unavailable, and a missing session is denied", async () => {
  const { browserToken, workspaceToken, provider } = clerkFixture(origin);
  const { harness, requests } = recordClerkRequests([
    Response.json({ status: "active", user_id: "user_fixture" }),
    new Response("", { status: 503 }),
    new Response("", { status: 503 }),
    new Response("", { status: 503 }),
    Response.json({ errors: [{ code: "resource_not_found" }] }, { status: 404 }),
  ]);
  const failures: string[] = [];
  const auth = createAuthWithClerkBackend(accounts(), (token) => provider.verify(token), {
    onProviderFailure: () => failures.push("session"),
  });
  harness.install();
  try {
    expect(await auth.check(`Bearer ${workspaceToken}`)).toBe(true);
    await expect(auth.check(`Bearer ${workspaceToken}`)).rejects.toThrow(UpstreamFailure);
    await expect(auth.exchange(`Bearer ${browserToken}`)).rejects.toThrow(UpstreamFailure);
    await expect(auth.renew(`Bearer ${workspaceToken}`)).rejects.toThrow(UpstreamFailure);
    expect(await auth.check(`Bearer ${workspaceToken}`)).toBe(false);
  } finally {
    harness.restore();
  }
  expect(requests.map((request) => request.method)).toEqual(["GET", "GET", "GET", "GET", "GET"]);
  expect(failures).toEqual(["session", "session", "session"]);
});

test("exchanges only a browser session token for the workspace session lifetime", async () => {
  const active = clerkFixture(origin);
  const auth = createClerkWorkspaceAuth(
    { ...active.options, ...session, now: active.now },
    active.provider,
    accounts(),
  );
  expect(await auth.exchange(`Bearer ${frontendClerkToken(origin)}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 604_800,
  });
  expect(active.minted).toEqual([28_800]);
  expect(await auth.exchange(`Bearer ${approvedClerkToken}`)).toBeUndefined();
  const revoked = clerkFixture(origin, "revoked");
  expect(
    await createClerkWorkspaceAuth({ ...revoked.options, ...session }, revoked.provider, accounts()).exchange(
      `Bearer ${frontendClerkToken(origin)}`,
    ),
  ).toBeUndefined();
  expect(revoked.minted).toEqual([]);
  expect(active.minted).toHaveLength(1);
});

test("mints and grants the workspace session for the lifetime it is given", async () => {
  const active = clerkFixture(origin);
  const opts = {
    ...active.options,
    lifetimeSeconds: 3_600,
    staffLifetimeSeconds: 1_800,
    customerMaxAgeSeconds: 86_400,
    now: active.now,
  };
  const auth = createClerkWorkspaceAuth(opts, active.provider, accounts());
  expect(await auth.exchange(`Bearer ${frontendClerkToken(origin)}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 86_400,
  });
  expect(active.minted).toEqual([3_600]);
});

function withCounters(fixture: ReturnType<typeof clerkFixture>) {
  const counts = { sessions: 0, accounts: 0 };
  const resolve: AccountDirectory["resolve"] = (id) => ((counts.accounts += 1), accounts().resolve(id));
  const provision: AccountDirectory["provision"] = (id) => ((counts.accounts += 1), accounts().provision(id));
  return {
    counts,
    provider: {
      ...fixture.provider,
      session: (id: string) => ((counts.sessions += 1), fixture.provider.session(id)),
    },
    directory: { resolve, provision } satisfies AccountDirectory,
  };
}

test("rejects a token at or past exp using the injected clock before contacting Clerk or accounts", async () => {
  const iat = Date.parse("2026-12-28T10:00:00.000Z") / 1_000;
  const exp = iat + 60;
  const fixture = clerkFixture(origin, "active", "expiring", "user_expiring", undefined, {
    iat,
    exp,
    now: fixedClerkClock((exp - 1) * 1_000),
  });
  const { counts, provider, directory } = withCounters(fixture);
  const authBefore = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: fixture.now },
    provider,
    directory,
  );
  expect(await authBefore.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 604_741,
  });
  expect(await authBefore.verify(`Bearer ${fixture.workspaceToken}`)).toMatchObject({
    sessionExpiresAt: new Date(exp * 1_000),
  });
  const snapshot = { ...counts };
  for (const offsetMs of [0, 1_000]) {
    const expired = createClerkWorkspaceAuth(
      { ...fixture.options, ...session, now: fixedClerkClock(exp * 1_000 + offsetMs) },
      provider,
      directory,
    );
    expect(await expired.check(`Bearer ${fixture.workspaceToken}`)).toBe(false);
    expect(await expired.verify(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
    expect(await expired.exchange(`Bearer ${fixture.browserToken}`)).toBeUndefined();
    expect(await expired.revoke(`Bearer ${fixture.workspaceToken}`)).toBe(false);
  }
  expect(counts).toEqual(snapshot);
});

function buildSignedJwtFactory(issuer: string, sid: string, sub: string) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", cat: "cl_B7d4PD111AAA" });
  const iat = Date.parse("2020-01-01T00:00:00.000Z") / 1_000;
  const exp = iat + 600;
  const signJwt = (override: object = {}) => {
    const claims = { iss: issuer, azp: origin, sid, sub, iat, nbf: iat, exp, ...override };
    const payload = `${header}.${encode(claims)}`;
    return `${payload}.${sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url")}`;
  };
  return { jwtKey: publicKey.export({ type: "spki", format: "pem" }).toString(), iat, exp, signJwt };
}

test("signed expired JWTs verify signature, issuer, azp, nbf and iat when allowExpired is set", async () => {
  const fixture = clerkFixture(origin, "active", "expiredrsa", "user_expiredrsa");
  const { jwtKey, iat, exp, signJwt } = buildSignedJwtFactory(
    fixture.options.issuer,
    fixture.sessionId,
    fixture.subject,
  );
  const expiredJwt = signJwt();
  const provider = createClerkSessionProvider({
    ...fixture.options,
    ...clerkApi,
    jwtKey,
    secretKey: "test-secret-key",
    now: fixedClerkClock(Date.parse("2026-12-28T12:00:00.000Z")),
    onInvalidToken() {},
    onProviderFailure: () => {
      throw new Error("Unexpected Clerk request");
    },
  });
  expect(await provider.verify(expiredJwt)).toBeUndefined();
  expect(await provider.verify(expiredJwt, { allowExpired: true })).toMatchObject({
    iss: fixture.options.issuer,
    azp: origin,
    sid: fixture.sessionId,
    sub: fixture.subject,
    exp,
  });
  expect(await provider.verify(`${expiredJwt.slice(0, -4)}AAAA`, { allowExpired: true })).toBeUndefined();
  const badIss = signJwt({ iss: "https://evil.example.test" });
  const badAzp = signJwt({ azp: "https://other.example.test" });
  expect(await provider.verify(badIss, { allowExpired: true })).toBeUndefined();
  expect(await provider.verify(badAzp, { allowExpired: true })).toBeUndefined();
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: fixedClerkClock((iat - 10) * 1_000) },
    { ...fixture.provider, verify: (token, options) => provider.verify(token, options) },
    accounts(),
  );
  expect(await auth.renew(`Bearer ${expiredJwt}`)).toBeUndefined();
});
