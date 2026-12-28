import { generateKeyPairSync, sign } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  approvedClerkToken,
  clerkFixture,
  clerkFixtureProvider,
  fixedClerkClock,
  fixtureSessionExpiry,
  frontendClerkToken,
} from "../../../../tests/fakes/clerk.ts";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import { createMigratedPgliteDatabase } from "../../../../tests/fakes/runtime-config-harness.ts";
import { createClerkSessionProvider, createClerkWorkspaceAuth, type AccountDirectory } from "../../index.ts";

const origin = "https://app.example.test";
const http = { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 10, maxBackoffMs: 20 };
const clerkApi = { apiBaseUrl: "https://clerk-api.example.test/v1", deadlineMs: 1_500, maxAttempts: 1, http };
const session = {
  lifetimeSeconds: 28_800,
  staffLifetimeSeconds: 28_800,
  customerMaxAgeSeconds: 604_800,
};
let accounts: AccountDirectory;
let close: (() => Promise<void>) | undefined;
beforeAll(async () => {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  const now = new Date("2026-12-28T10:00:00Z");
  accounts = {
    resolve: (identity) => database.resolveAccount(identity),
    provision: (identity) => database.provisionAccount({ ...identity, now, settings: {} }),
  };
  close = () => database.close();
}, 30_000);
afterAll(() => close?.());

test("rejects malformed credentials before contacting Clerk", async () => {
  const { options } = clerkFixture(origin);
  const provider = createClerkSessionProvider({
    ...options,
    ...clerkApi,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure() {
      throw new Error("Unexpected Clerk request");
    },
  });
  const auth = createClerkWorkspaceAuth({ ...options, ...session }, provider, accounts);
  expect(await auth.check("Bearer invalid-token")).toBe(false);
  expect(await auth.exchange("Bearer invalid-token")).toBeUndefined();
});

const issuedAt = Date.parse("2026-12-28T10:00:00Z") / 1_000;

test.each([
  { fva: [8, 3], iat: issuedAt, age: 225 },
  { fva: [8, 0], iat: issuedAt, age: 45 },
  { fva: [8, -1], iat: issuedAt, age: undefined },
  { fva: [8, "0"], iat: issuedAt, age: undefined },
  { fva: [8, 0, 0], iat: issuedAt, age: undefined },
  { fva: [8, 0], iat: undefined, age: undefined },
  { fva: [8, 0], iat: issuedAt + 46, age: undefined },
])("reads the second-factor age from verified claims ($fva, $iat)", async ({ fva, iat, age }) => {
  const fixture = clerkFixture(origin, "active", "factor", "user_factor", { iat, fva });
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: () => new Date("2026-12-28T10:00:45Z") },
    fixture.provider,
    accounts,
  );
  await auth.exchange(`Bearer ${fixture.browserToken}`);
  const principal = await auth.verify(`Bearer ${fixture.workspaceToken}`);
  expect(principal).toMatchObject({ sessionExpiresAt: new Date(fixtureSessionExpiry) });
  expect(principal?.secondFactorAgeSeconds).toBe(age);
});

test("requires the second-factor claim to be covered by Clerk's signature", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const fixture = clerkFixture(origin, "active", "signed", "user_signed");
  const iat = Date.parse("2020-01-01T00:00:00Z") / 1_000;
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", cat: "cl_B7d4PD111AAA" });
  const claims = {
    iss: fixture.options.issuer,
    azp: origin,
    sid: fixture.sessionId,
    sub: fixture.subject,
    iat,
    exp: Date.parse(fixtureSessionExpiry) / 1_000,
    fva: [5, 3],
  };
  const payload = `${header}.${encode(claims)}`;
  const signature = sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url");
  const { harness } = recordClerkRequests([
    Response.json({ status: "active", user_id: fixture.subject }),
    Response.json({ jwt: fixture.workspaceToken }),
    Response.json({ status: "active", user_id: fixture.subject }),
  ]);
  const provider = createClerkSessionProvider({
    ...fixture.options,
    ...clerkApi,
    jwtKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure() {
      throw new Error("Unexpected Clerk request");
    },
  });
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: () => new Date((iat + 45) * 1_000) },
    provider,
    accounts,
  );
  harness.install();
  try {
    const authorization = `Bearer ${payload}.${signature}`;
    expect(await auth.exchange(authorization)).toEqual({
      token: fixture.workspaceToken,
      maxAgeSeconds: 604_755,
    });
    const tampered = `${header}.${encode({ ...claims, fva: [5, 0] })}.${signature}`;
    expect(await auth.verify(`Bearer ${tampered}`)).toBeUndefined();
    expect(await auth.verify(authorization)).toMatchObject({ secondFactorAgeSeconds: 225 });
  } finally {
    harness.restore();
  }
});

test("requires Clerk claims for the workspace and an active session for the same user", async () => {
  const active = clerkFixture(origin);
  const revoked = clerkFixture(origin, "revoked");
  const otherOrigin = clerkFixture("https://other.example.test");
  const minted = `Bearer ${approvedClerkToken}`;
  const browser = `Bearer ${frontendClerkToken(origin)}`;
  const auth = createClerkWorkspaceAuth({ ...active.options, ...session }, active.provider, accounts);
  expect(await auth.check(minted)).toBe(true);
  expect(await auth.check(browser)).toBe(true);
  expect(
    await createClerkWorkspaceAuth({ ...revoked.options, ...session }, revoked.provider, accounts).check(minted),
  ).toBe(false);
  expect(
    await createClerkWorkspaceAuth({ ...active.options, ...session }, otherOrigin.provider, accounts).check(
      `Bearer ${frontendClerkToken("https://other.example.test")}`,
    ),
  ).toBe(false);
});

function recordClerkRequests(responses: Response[]) {
  const harness = createFetchHarness();
  const requests: {
    url: string;
    method: string;
    body: unknown;
    authorization: string | null;
    cacheControl: string | null;
  }[] = [];
  harness.respondWith(async (input, init) => {
    const request = new Request(input, init);
    requests.push({
      url: request.url,
      method: request.method,
      body: request.body === null ? undefined : await request.json(),
      authorization: request.headers.get("authorization"),
      cacheControl: request.headers.get("cache-control"),
    });
    return responses.shift() ?? new Response("", { status: 500 });
  });
  return { harness, requests };
}

function createAuthWithClerkBackend(
  verify: ReturnType<typeof clerkFixture>["provider"]["verify"],
  onProviderFailure: () => void = () => {
    throw new Error("Unexpected Clerk failure");
  },
  now?: () => Date,
) {
  const { options } = clerkFixture(origin);
  const provider = createClerkSessionProvider({
    ...options,
    ...clerkApi,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure,
  });
  return createClerkWorkspaceAuth(
    { ...options, ...session, ...(now ? { now } : {}) },
    { ...provider, verify },
    accounts,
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
  const auth = createAuthWithClerkBackend((token) => provider.verify(token), undefined, now);
  const browser = `Bearer ${browserToken}`;
  const workspace = `Bearer ${workspaceToken}`;
  harness.install();
  try {
    expect(await auth.exchange(browser)).toEqual({ token: workspaceToken, maxAgeSeconds: 604_800 });
    expect(await auth.check(workspace)).toBe(true);
    expect(await auth.check(workspace)).toBe(false);
    expect(await auth.exchange(browser)).toBeUndefined();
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
    accounts,
  );
  const originalBrowser = `Bearer ${original.browserToken}`;
  const originalWorkspace = `Bearer ${original.workspaceToken}`;
  expect(await auth.check(originalWorkspace)).toBe(true);

  original.setSessionStatus("revoked");
  expect(await auth.check(originalWorkspace)).toBe(false);
  fresh.setSessionStatus("active");
  expect(await auth.exchange(`Bearer ${fresh.browserToken}`)).toEqual({
    token: fresh.workspaceToken,
    maxAgeSeconds: 604_800,
  });
  expect(await auth.check(`Bearer ${fresh.workspaceToken}`)).toBe(true);
  expect(await auth.check(originalWorkspace)).toBe(false);
  expect(await auth.exchange(originalBrowser)).toBeUndefined();
});

test("Clerk unavailability denies verification and exchange even for a previously active session", async () => {
  const { browserToken, workspaceToken, provider } = clerkFixture(origin);
  const { harness, requests } = recordClerkRequests([
    Response.json({ status: "active", user_id: "user_fixture" }),
    new Response("", { status: 503 }),
    new Response("", { status: 503 }),
  ]);
  const failures: string[] = [];
  const auth = createAuthWithClerkBackend(
    (token) => provider.verify(token),
    () => failures.push("session"),
  );
  harness.install();
  try {
    expect(await auth.check(`Bearer ${workspaceToken}`)).toBe(true);
    expect(await auth.check(`Bearer ${workspaceToken}`)).toBe(false);
    expect(await auth.exchange(`Bearer ${browserToken}`)).toBeUndefined();
  } finally {
    harness.restore();
  }
  expect(requests.map((request) => request.method)).toEqual(["GET", "GET", "GET"]);
  expect(failures).toEqual(["session", "session"]);
});

test("mints the workspace session through the Clerk Backend API without retrying", async () => {
  const { harness, requests } = recordClerkRequests([
    Response.json({ object: "token", jwt: "minted" }),
    new Response("", { status: 503 }),
  ]);
  const failures: string[] = [];
  const provider = createClerkSessionProvider({
    ...clerkFixture(origin).options,
    ...clerkApi,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure: () => failures.push("mint"),
  });
  harness.install();
  try {
    expect(await provider.mint("sess_fixture", 28_800)).toEqual({ jwt: "minted" });
    expect(await provider.mint("sess_fixture", 28_800)).toBeUndefined();
  } finally {
    harness.restore();
  }
  const mint = {
    url: "https://clerk-api.example.test/v1/sessions/sess_fixture/tokens",
    method: "POST",
    body: { expires_in_seconds: 28_800 },
    authorization: "Bearer test-secret-key",
    cacheControl: null,
  };
  expect(requests).toEqual([mint, mint]);
  expect(failures).toEqual(["mint"]);
});

test("exchanges only a browser session token for the workspace session lifetime", async () => {
  const active = clerkFixture(origin);
  const auth = createClerkWorkspaceAuth(
    { ...active.options, ...session, now: active.now },
    active.provider,
    accounts,
  );
  expect(await auth.exchange(`Bearer ${frontendClerkToken(origin)}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 604_800,
  });
  expect(active.minted).toEqual([28_800]);

  expect(await auth.exchange(`Bearer ${approvedClerkToken}`)).toBeUndefined();
  const revoked = clerkFixture(origin, "revoked");
  expect(
    await createClerkWorkspaceAuth({ ...revoked.options, ...session }, revoked.provider, accounts).exchange(
      `Bearer ${frontendClerkToken(origin)}`,
    ),
  ).toBeUndefined();
  expect(revoked.minted).toEqual([]);
  expect(active.minted).toHaveLength(1);
});

test("mints and grants the workspace session for the lifetime it is given", async () => {
  const active = clerkFixture(origin);
  const auth = createClerkWorkspaceAuth(
    {
      ...active.options,
      lifetimeSeconds: 3_600,
      staffLifetimeSeconds: 1_800,
      customerMaxAgeSeconds: 86_400,
      now: active.now,
    },
    active.provider,
    accounts,
  );
  expect(await auth.exchange(`Bearer ${frontendClerkToken(origin)}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 86_400,
  });
  expect(active.minted).toEqual([3_600]);
});

function providerWithBudget(budget: { deadlineMs: number; maxAttempts: number }, onProviderFailure: () => void) {
  return createClerkSessionProvider({
    ...clerkFixture(origin).options,
    ...clerkApi,
    ...budget,
    jwtKey: "test-public-key",
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure,
  });
}

test("retries a session lookup within the Clerk budget and never retries a mint", async () => {
  const active = { status: "active", user_id: "user_fixture" };
  const { harness, requests } = recordClerkRequests([
    new Response("", { status: 503 }),
    Response.json(active),
    new Response("", { status: 503 }),
    new Response("", { status: 503 }),
  ]);
  const failures: string[] = [];
  const provider = providerWithBudget({ deadlineMs: 1_500, maxAttempts: 3 }, () => failures.push("clerk"));
  harness.install();
  try {
    expect(await provider.session("sess_fixture")).toEqual(active);
    expect(await provider.mint("sess_fixture", 60)).toBeUndefined();
  } finally {
    harness.restore();
  }
  expect(requests.map((request) => request.method)).toEqual(["GET", "GET", "POST"]);
  expect(failures).toEqual(["clerk"]);
});

test("gives up on a Clerk lookup at the Clerk deadline", async () => {
  const harness = createFetchHarness();
  harness.respondWith(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return Response.json({ status: "active", user_id: "user_fixture" });
  });
  const failures: string[] = [];
  const provider = providerWithBudget({ deadlineMs: 50, maxAttempts: 1 }, () => failures.push("clerk"));
  harness.install();
  const started = Date.now();
  try {
    expect(await provider.session("sess_fixture")).toBeUndefined();
  } finally {
    harness.restore();
  }
  expect(Date.now() - started).toBeLessThan(250);
  expect(failures).toEqual(["clerk"]);
});

test("rejects a token at or past exp using the injected clock before contacting Clerk or accounts", async () => {
  const iat = Date.parse("2026-12-28T10:00:00.000Z") / 1_000;
  const exp = iat + 60;
  const fixture = clerkFixture(origin, "active", "expiring", "user_expiring", undefined, {
    iat,
    exp,
    now: fixedClerkClock((exp - 1) * 1_000),
  });
  let sessionLookups = 0;
  let accountReads = 0;
  const provider = {
    ...fixture.provider,
    session(id: string) {
      sessionLookups += 1;
      return fixture.provider.session(id);
    },
  };
  const countingAccounts: AccountDirectory = {
    resolve(identity) {
      accountReads += 1;
      return accounts.resolve(identity);
    },
    provision(identity) {
      accountReads += 1;
      return accounts.provision(identity);
    },
  };
  const beforeExpiry = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: fixture.now },
    provider,
    countingAccounts,
  );
  expect(await beforeExpiry.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 604_741,
  });
  expect(await beforeExpiry.verify(`Bearer ${fixture.workspaceToken}`)).toMatchObject({
    sessionExpiresAt: new Date(exp * 1_000),
  });
  const lookupsBeforeExpiry = sessionLookups;
  const accountReadsBeforeExpiry = accountReads;

  for (const offsetMs of [0, 1_000]) {
    const expired = createClerkWorkspaceAuth(
      { ...fixture.options, ...session, now: fixedClerkClock(exp * 1_000 + offsetMs) },
      provider,
      countingAccounts,
    );
    expect(await expired.check(`Bearer ${fixture.workspaceToken}`)).toBe(false);
    expect(await expired.verify(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
    expect(await expired.exchange(`Bearer ${fixture.browserToken}`)).toBeUndefined();
    expect(await expired.revoke(`Bearer ${fixture.workspaceToken}`)).toBe(false);
  }
  expect(sessionLookups).toBe(lookupsBeforeExpiry);
  expect(accountReads).toBe(accountReadsBeforeExpiry);
});

test("revokes a live session via the Clerk Backend API without retrying and rejects replay", async () => {
  const { workspaceToken, provider } = clerkFixture(origin);
  const active = { status: "active", user_id: "user_fixture" };
  const revoked = { status: "revoked", user_id: "user_fixture" };
  const { harness, requests } = recordClerkRequests([
    Response.json(active),
    Response.json(revoked),
    Response.json(revoked),
  ]);
  const auth = createAuthWithClerkBackend((token) => provider.verify(token));
  harness.install();
  try {
    expect(await auth.revoke(`Bearer ${workspaceToken}`)).toBe(true);
    expect(await auth.check(`Bearer ${workspaceToken}`)).toBe(false);
  } finally {
    harness.restore();
  }
  expect(requests).toEqual([
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_fixture",
      method: "GET",
      body: undefined,
      authorization: "Bearer test-secret-key",
      cacheControl: "no-cache, no-store",
    },
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_fixture/revoke",
      method: "POST",
      body: {},
      authorization: "Bearer test-secret-key",
      cacheControl: null,
    },
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_fixture",
      method: "GET",
      body: undefined,
      authorization: "Bearer test-secret-key",
      cacheControl: "no-cache, no-store",
    },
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
  expect(unavailable.requests.map((request) => request.method)).toEqual(["POST"]);
  expect(failures).toEqual(["revoke"]);
});

test("renews an active customer session up to customerMaxAgeSeconds, accepting past exp only on renew", async () => {
  const sessionStart = Date.parse("2026-12-20T00:00:00.000Z") / 1_000;
  const maxAge = 604_800;
  const lifetime = 3_600;
  // Token issued 6d 22h 40m after session start, expiring 1,200s before max age.
  const tokenIat = sessionStart + 600_000;
  const tokenExp = tokenIat + lifetime;
  const fixture = clerkFixture(origin, "active", "renew", "user_renew", undefined, {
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

  // Exchange provisions the account with remaining customer max age from session.created_at.
  const atTokenIat = createClerkWorkspaceAuth(
    { ...baseOptions, now: fixedClerkClock(tokenIat * 1_000) },
    fixture.provider,
    accounts,
  );
  expect(await atTokenIat.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 4_800,
  });
  expect(fixture.minted).toEqual([3_600]);

  // Past token exp (500s left of the 7-day customer max age): verify fails, renew succeeds and caps mint.
  const nowAfterExp = sessionStart + maxAge - 500;
  const afterExp = createClerkWorkspaceAuth(
    { ...baseOptions, now: fixedClerkClock(nowAfterExp * 1_000) },
    fixture.provider,
    accounts,
  );
  expect(await afterExp.verify(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
  expect(await afterExp.renew(`Bearer ${fixture.workspaceToken}`)).toEqual({
    token: fixture.workspaceToken,
    expiresAt: new Date((nowAfterExp + 500) * 1_000).toISOString(),
    maxAgeSeconds: 500,
  });
  expect(fixture.minted).toEqual([3_600, 500]);

  // At and past customerMaxAgeSeconds: renewal is refused.
  for (const age of [maxAge, maxAge + 1]) {
    const expiredMax = createClerkWorkspaceAuth(
      { ...baseOptions, now: fixedClerkClock((sessionStart + age) * 1_000) },
      fixture.provider,
      accounts,
    );
    expect(await expiredMax.renew(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
  }
  expect(fixture.minted).toEqual([3_600, 500]);

  // Missing session start metadata fails closed on renewal.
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
  const noStartAuth = createClerkWorkspaceAuth(
    { ...baseOptions, now: fixedClerkClock((sessionStart + 60) * 1_000) },
    noStartProvider,
    accounts,
  );
  expect(await noStartAuth.renew(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();

  // Revoked session cannot renew.
  fixture.setSessionStatus("revoked");
  expect(await afterExp.renew(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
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
    accounts,
  );
  expect(await auth.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 14_400,
  });
  expect(fixture.minted).toEqual([14_400]);
  expect(await auth.renew(`Bearer ${fixture.workspaceToken}`)).toBeUndefined();
  expect(fixture.minted).toEqual([14_400]);
});

test("signed expired JWTs verify signature, issuer, azp, nbf and iat when allowExpired is set", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const fixture = clerkFixture(origin, "active", "expiredrsa", "user_expiredrsa");
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", cat: "cl_B7d4PD111AAA" });
  const signJwt = (claims: object) => {
    const payload = `${header}.${encode(claims)}`;
    return `${payload}.${sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url")}`;
  };
  const iat = Math.floor(Date.now() / 1_000) - 3_600;
  const exp = iat + 600;
  const expiredJwt = signJwt({
    iss: fixture.options.issuer,
    azp: origin,
    sid: fixture.sessionId,
    sub: fixture.subject,
    iat,
    nbf: iat,
    exp,
  });
  const wrongIssuer = signJwt({
    iss: "https://evil.example.test",
    azp: origin,
    sid: fixture.sessionId,
    sub: fixture.subject,
    iat,
    nbf: iat,
    exp,
  });
  const wrongAzp = signJwt({
    iss: fixture.options.issuer,
    azp: "https://other.example.test",
    sid: fixture.sessionId,
    sub: fixture.subject,
    iat,
    nbf: iat,
    exp,
  });
  const provider = createClerkSessionProvider({
    ...fixture.options,
    ...clerkApi,
    jwtKey: publicKey.export({ type: "spki", format: "pem" }).toString(),
    secretKey: "test-secret-key",
    onInvalidToken() {},
    onProviderFailure() {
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
  expect(await provider.verify(wrongIssuer, { allowExpired: true })).toBeUndefined();
  expect(await provider.verify(wrongAzp, { allowExpired: true })).toBeUndefined();

  // Future nbf / iat must be rejected against the injected clock even when allowExpired is true.
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: fixedClerkClock((iat - 10) * 1_000) },
    {
      ...fixture.provider,
      verify: (token, options) => provider.verify(token, options),
    },
    accounts,
  );
  expect(await auth.renew(`Bearer ${expiredJwt}`)).toBeUndefined();
});

test("reads a sanitized profile without provider identifiers and allows only Google avatar URLs", async () => {
  const { harness, requests } = recordClerkRequests([
    Response.json({ status: "active", user_id: "user_google_profile" }),
    Response.json({
      id: "user_google_profile",
      primary_email_address_id: "idn_primary",
      image_url: "https://img.clerk.com/default.png",
      email_addresses: [
        { id: "idn_primary", email_address: "ada@example.test", verification: { status: "verified" } },
      ],
      external_accounts: [
        {
          id: "ext_google",
          provider: "oauth_google",
          first_name: " Ada ",
          last_name: " Lovelace ",
          avatar_url: "https://lh3.googleusercontent.com/a/ada-photo=s96-c",
          verification: { status: "verified" },
        },
      ],
    }),
    Response.json({ status: "active", user_id: "user_google_profile" }),
    Response.json({
      id: "user_google_profile",
      primary_email_address_id: "idn_unverified",
      email_addresses: [
        { id: "idn_unverified", email_address: "unverified@example.test", verification: { status: "unverified" } },
      ],
      external_accounts: [
        {
          id: "ext_bad_avatar",
          provider: "oauth_google",
          first_name: "Grace",
          avatar_url: "https://img.clerk.com/not-google.png",
          image_url: "http://lh3.googleusercontent.com/insecure.png",
          verification: { status: "verified" },
        },
      ],
    }),
  ]);
  const fixture = clerkFixture(origin, "active", "googleprofile", "user_google_profile");
  const auth = createAuthWithClerkBackend((token) => fixture.provider.verify(token));
  harness.install();
  try {
    const first = await auth.profile(`Bearer ${fixture.workspaceToken}`);
    expect(first).toEqual({
      email: "ada@example.test",
      avatarUrl: "https://lh3.googleusercontent.com/a/ada-photo=s96-c",
      linkedMethods: ["email", "google"],
      googleName: "Ada Lovelace",
    });
    const serialized = JSON.stringify(first);
    for (const forbidden of [
      "user_google_profile",
      "idn_primary",
      "ext_google",
      "oauth_google",
      "img.clerk.com",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }

    const second = await auth.profile(`Bearer ${fixture.workspaceToken}`);
    expect(second).toEqual({
      email: null,
      avatarUrl: null,
      linkedMethods: ["google"],
      googleName: "Grace",
    });
  } finally {
    harness.restore();
  }
  expect(requests.map((request) => request.url)).toEqual([
    "https://clerk-api.example.test/v1/sessions/sess_googleprofile",
    "https://clerk-api.example.test/v1/users/user_google_profile",
    "https://clerk-api.example.test/v1/sessions/sess_googleprofile",
    "https://clerk-api.example.test/v1/users/user_google_profile",
  ]);
  expect(requests[1]?.cacheControl).toBe("no-cache, no-store");
});

test("seeds the Google display name only on first provisioning", async () => {
  const fixture = clerkFixture(origin, "active", "seed", "user_seed_google", undefined, undefined, {
    email: "seed@example.test",
    google: {
      firstName: "Alan",
      lastName: "Turing",
      avatarUrl: "https://lh3.googleusercontent.com/a/alan",
    },
  });
  const seeded: string[] = [];
  const seededAccounts: AccountDirectory = {
    ...accounts,
    seedDisplayName: (_account, name) => {
      seeded.push(name);
      return Promise.resolve();
    },
  };
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: fixture.now },
    fixture.provider,
    seededAccounts,
  );
  expect(await auth.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 604_800,
  });
  expect(await auth.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 604_800,
  });
  expect(seeded).toEqual(["Alan Turing"]);
});

test("revokes every active session for the user via the Clerk Backend API and fails closed on errors", async () => {
  const s1 = clerkFixture(origin, "active", "dev1", "user_all");
  const s2 = clerkFixture(origin, "active", "dev2", "user_all");
  const s3 = clerkFixture(origin, "active", "dev3", "user_all");
  const combined = clerkFixtureProvider(s1, s2, s3);

  const { harness, requests } = recordClerkRequests([
    Response.json({ status: "active", user_id: "user_all" }),
    Response.json({
      data: [
        { id: "sess_dev1", status: "active", user_id: "user_all" },
        { id: "sess_dev2", status: "active", user_id: "user_all" },
        { id: "sess_dev3", status: "active", user_id: "user_all" },
      ],
      total_count: 3,
    }),
    Response.json({ status: "revoked", user_id: "user_all" }),
    Response.json({ status: "revoked", user_id: "user_all" }),
    Response.json({ status: "revoked", user_id: "user_all" }),
  ]);
  const auth = createAuthWithClerkBackend((token) => combined.verify(token));
  harness.install();
  try {
    expect(await auth.revokeAll(`Bearer ${s1.workspaceToken}`)).toBe(true);
  } finally {
    harness.restore();
  }
  expect(requests).toEqual([
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_dev1",
      method: "GET",
      body: undefined,
      authorization: "Bearer test-secret-key",
      cacheControl: "no-cache, no-store",
    },
    {
      url: "https://clerk-api.example.test/v1/sessions?user_id=user_all&status=active&paginated=true&limit=100",
      method: "GET",
      body: undefined,
      authorization: "Bearer test-secret-key",
      cacheControl: "no-cache, no-store",
    },
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_dev1/revoke",
      method: "POST",
      body: {},
      authorization: "Bearer test-secret-key",
      cacheControl: null,
    },
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_dev2/revoke",
      method: "POST",
      body: {},
      authorization: "Bearer test-secret-key",
      cacheControl: null,
    },
    {
      url: "https://clerk-api.example.test/v1/sessions/sess_dev3/revoke",
      method: "POST",
      body: {},
      authorization: "Bearer test-secret-key",
      cacheControl: null,
    },
  ]);

  // Refuses when the session list includes another user's session.
  const crossUser = clerkFixture(origin, "active", "cross", "user_cross");
  const crossAuth = createClerkWorkspaceAuth(
    { ...crossUser.options, ...session, now: crossUser.now },
    {
      ...crossUser.provider,
      sessionsForUser: () =>
        Promise.resolve({
          data: [
            { id: crossUser.sessionId, status: "active", user_id: "user_cross" },
            { id: "sess_intruder", status: "active", user_id: "user_other" },
          ],
          total_count: 2,
        }),
    },
    accounts,
  );
  expect(await crossAuth.revokeAll(`Bearer ${crossUser.workspaceToken}`)).toBe(false);
  expect(crossUser.revoked).toEqual([]);

  // Reports false when any revoke fails, while still revoking the remaining sessions.
  const a1 = clerkFixture(origin, "active", "p1", "user_partial");
  const a2 = clerkFixture(origin, "unavailable", "p2", "user_partial");
  const a3 = clerkFixture(origin, "active", "p3", "user_partial");
  const partialAuth = createClerkWorkspaceAuth(
    { ...a1.options, ...session, now: a1.now },
    {
      ...clerkFixtureProvider(a1, a2, a3),
      sessionsForUser: () =>
        Promise.resolve({
          data: [
            { id: a1.sessionId, status: "active", user_id: "user_partial" },
            { id: a2.sessionId, status: "active", user_id: "user_partial" },
            { id: a3.sessionId, status: "active", user_id: "user_partial" },
          ],
          total_count: 3,
        }),
    },
    accounts,
  );
  expect(await partialAuth.revokeAll(`Bearer ${a1.workspaceToken}`)).toBe(false);
  expect([a1.revoked, a2.revoked, a3.revoked]).toEqual([["sess_p1"], [], ["sess_p3"]]);
});

test.each([
  { fva: [2, -1], iat: issuedAt, firstAge: 165, secondAge: undefined },
  { fva: [8, 3], iat: issuedAt, firstAge: 525, secondAge: 225 },
  { fva: [-1, 0], iat: issuedAt, firstAge: undefined, secondAge: 45 },
  { fva: [0, -1], iat: undefined, firstAge: undefined, secondAge: undefined },
  { fva: [0, -1], iat: issuedAt + 46, firstAge: undefined, secondAge: undefined },
])("reads the first-factor age from verified claims ($fva, $iat)", async ({ fva, iat, firstAge, secondAge }) => {
  const fixture = clerkFixture(origin, "active", "firstfactor", "user_firstfactor", { iat, fva });
  const auth = createClerkWorkspaceAuth(
    { ...fixture.options, ...session, now: () => new Date("2026-12-28T10:00:45Z") },
    fixture.provider,
    accounts,
  );
  await auth.exchange(`Bearer ${fixture.browserToken}`);
  const principal = await auth.verify(`Bearer ${fixture.workspaceToken}`);
  expect(principal?.firstFactorAgeSeconds).toBe(firstAge);
  expect(principal?.secondFactorAgeSeconds).toBe(secondAge);
});

test("runs the full Clerk Backend API email change flow and maps verification errors", async () => {
  const userJson = (emails: object[], primaryId: string) => ({
    id: "user_email_change",
    primary_email_address_id: primaryId,
    email_addresses: emails,
    external_accounts: [],
  });
  const oldEmail = { id: "idn_old", email_address: "old@example.test", verification: { status: "verified" } };
  const newPending = {
    id: "idn_new",
    email_address: "new@example.test",
    verification: { status: "unverified" },
  };
  const newVerified = {
    id: "idn_new",
    email_address: "new@example.test",
    verification: { status: "verified" },
  };
  const { harness, requests } = recordClerkRequests([
    // startEmailChange
    Response.json({ status: "active", user_id: "user_email_change" }),
    Response.json(userJson([oldEmail], "idn_old")),
    Response.json(newPending),
    Response.json(newPending),
    // completeEmailChange (wrong code)
    Response.json({ status: "active", user_id: "user_email_change" }),
    Response.json(userJson([oldEmail, newPending], "idn_old")),
    Response.json({ errors: [{ code: "form_code_incorrect" }] }, { status: 422 }),
    // completeEmailChange (expired code)
    Response.json({ status: "active", user_id: "user_email_change" }),
    Response.json(userJson([oldEmail, newPending], "idn_old")),
    Response.json({ verification: { status: "expired" } }),
    // completeEmailChange (success)
    Response.json({ status: "active", user_id: "user_email_change" }),
    Response.json(userJson([oldEmail, newPending], "idn_old")),
    Response.json(newVerified),
    Response.json({ ...newVerified, primary: true }),
    Response.json({ deleted: true, id: "idn_old" }),
    Response.json(userJson([newVerified], "idn_new")),
  ]);
  const fixture = clerkFixture(origin, "active", "emailchg", "user_email_change");
  const auth = createAuthWithClerkBackend((token) => fixture.provider.verify(token));
  harness.install();
  try {
    expect(await auth.startEmailChange(`Bearer ${fixture.workspaceToken}`, "  New@Example.test  ")).toEqual({
      kind: "verification-sent",
      email: "new@example.test",
    });
    expect(
      await auth.completeEmailChange(`Bearer ${fixture.workspaceToken}`, "new@example.test", "000000"),
    ).toEqual({ kind: "incorrect" });
    expect(
      await auth.completeEmailChange(`Bearer ${fixture.workspaceToken}`, "new@example.test", "111111"),
    ).toEqual({ kind: "expired" });
    const completed = await auth.completeEmailChange(
      `Bearer ${fixture.workspaceToken}`,
      "new@example.test",
      "424242",
    );
    expect(completed).toEqual({
      kind: "updated",
      profile: {
        email: "new@example.test",
        avatarUrl: null,
        linkedMethods: ["email"],
        googleName: null,
      },
    });
    expect(JSON.stringify(completed)).not.toContain("idn_new");
    expect(JSON.stringify(completed)).not.toContain("idn_old");
    expect(JSON.stringify(completed)).not.toContain("user_email_change");
  } finally {
    harness.restore();
  }
  const mutations = requests
    .filter((request) => request.method !== "GET")
    .map((request) => ({ method: request.method, url: request.url, body: request.body }));
  expect(mutations).toEqual([
    {
      method: "POST",
      url: "https://clerk-api.example.test/v1/email_addresses",
      body: {
        user_id: "user_email_change",
        email_address: "new@example.test",
        verified: false,
        primary: false,
      },
    },
    {
      method: "POST",
      url: "https://clerk-api.example.test/v1/email_addresses/idn_new/prepare_verification",
      body: { strategy: "email_code" },
    },
    {
      method: "POST",
      url: "https://clerk-api.example.test/v1/email_addresses/idn_new/attempt_verification",
      body: { code: "000000" },
    },
    {
      method: "POST",
      url: "https://clerk-api.example.test/v1/email_addresses/idn_new/attempt_verification",
      body: { code: "111111" },
    },
    {
      method: "POST",
      url: "https://clerk-api.example.test/v1/email_addresses/idn_new/attempt_verification",
      body: { code: "424242" },
    },
    {
      method: "PATCH",
      url: "https://clerk-api.example.test/v1/email_addresses/idn_new",
      body: { primary: true },
    },
    {
      method: "DELETE",
      url: "https://clerk-api.example.test/v1/email_addresses/idn_old",
      body: undefined,
    },
  ]);
});
