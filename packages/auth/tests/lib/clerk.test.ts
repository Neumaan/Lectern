import { generateKeyPairSync, sign } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  approvedClerkToken,
  clerkFixture,
  clerkFixtureProvider,
  fixtureSessionExpiry,
  frontendClerkToken,
} from "../../../../tests/fakes/clerk.ts";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import { createMigratedPgliteDatabase } from "../../../../tests/fakes/runtime-config-harness.ts";
import { createClerkSessionProvider, createClerkWorkspaceAuth, type AccountDirectory } from "../../index.ts";

const origin = "https://app.example.test";
const http = { deadlineMs: 8_000, maxAttempts: 5, baseBackoffMs: 10, maxBackoffMs: 20 };
const clerkApi = { apiBaseUrl: "https://clerk-api.example.test/v1", deadlineMs: 1_500, maxAttempts: 1, http };
const session = { lifetimeSeconds: 28_800 };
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
    expect(await auth.exchange(authorization)).toEqual({ token: fixture.workspaceToken, maxAgeSeconds: 28_800 });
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
  return createClerkWorkspaceAuth({ ...options, ...session }, { ...provider, verify }, accounts);
}

test("verifies fresh Clerk session status when previously accepted credentials are replayed after revocation", async () => {
  const { browserToken, workspaceToken, provider } = clerkFixture(origin);
  const active = { status: "active", user_id: "user_fixture" };
  const revoked = { ...active, status: "revoked" };
  const { harness, requests } = recordClerkRequests([
    Response.json(active),
    Response.json({ jwt: workspaceToken }),
    Response.json(active),
    Response.json(revoked),
    Response.json(revoked),
  ]);
  const auth = createAuthWithClerkBackend((token) => provider.verify(token));
  const browser = `Bearer ${browserToken}`;
  const workspace = `Bearer ${workspaceToken}`;
  harness.install();
  try {
    expect(await auth.exchange(browser)).toEqual({ token: workspaceToken, maxAgeSeconds: 28_800 });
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
    { ...original.options, ...session },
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
    maxAgeSeconds: 28_800,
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
  const auth = createClerkWorkspaceAuth({ ...active.options, ...session }, active.provider, accounts);
  expect(await auth.exchange(`Bearer ${frontendClerkToken(origin)}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 28_800,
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
  const auth = createClerkWorkspaceAuth({ ...active.options, lifetimeSeconds: 3_600 }, active.provider, accounts);
  expect(await auth.exchange(`Bearer ${frontendClerkToken(origin)}`)).toEqual({
    token: approvedClerkToken,
    maxAgeSeconds: 3_600,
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
  const fixture = clerkFixture(origin, "active", "seed", "user_seed_google", undefined, {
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
  const auth = createClerkWorkspaceAuth({ ...fixture.options, ...session }, fixture.provider, seededAccounts);
  expect(await auth.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 28_800,
  });
  expect(await auth.exchange(`Bearer ${fixture.browserToken}`)).toEqual({
    token: fixture.workspaceToken,
    maxAgeSeconds: 28_800,
  });
  expect(seeded).toEqual(["Alan Turing"]);
});
