import { providerSubjectSchema } from "@acme/auth";
import { privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth, type Principal } from "@acme/auth";
import { defaultProductSettings } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv, resolveAccount, type Database, type DatabasePool } from "@acme/db";
import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { clerkFixture, clerkFixtureProvider, fixtureSessionExpiry } from "../../../tests/fakes/clerk.ts";
import { createClerkFrontendApi, fixtureCodes, newCustomer } from "../../../tests/fakes/clerk-frontend-api.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createAccountDirectory } from "./account-directory.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";

const origin = "https://app.example.test";
const sessionLimits = loadOutboundBudgets({}).workspaceSession;
const termsVersion = "2027-01";

async function accountCount(pool: DatabasePool) {
  await pool.query("RESET ROLE");
  try {
    return await pool.query("SELECT count(*)::int AS count FROM app.identity_links");
  } finally {
    await pool.query("SET ROLE slides_app");
  }
}

type ClerkFixture = ReturnType<typeof clerkFixture>;

function observingClerk(pool: DatabasePool, sessions: ClerkFixture[]) {
  const provider = clerkFixtureProvider(...sessions);
  const accountsAtMint = new Map<string, Awaited<ReturnType<typeof resolveAccount>>>();
  return {
    accountsAtMint,
    provider: {
      ...provider,
      async mint(id: string, lifetime: number) {
        const session = sessions.find(({ sessionId }) => sessionId === id);
        if (session === undefined) throw new Error("Unknown fixture session");
        accountsAtMint.set(id, await resolveAccount(pool, { provider: "clerk", subject: session.subject }));
        return provider.mint(id, lifetime);
      },
    },
  };
}

async function readOwners(database: Database, principal: Principal) {
  const owners = await database.withTenant(principal.tenantId, (tx) =>
    tx.execute("SELECT id, terms_version FROM app.users"),
  );
  return { principal, owners };
}

async function setup(first: ClerkFixture, ...otherSessions: ClerkFixture[]) {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const { provider, accountsAtMint } = observingClerk(pool, [first, ...otherSessions]);
  let connects = 0;
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), {
    ...pool,
    connect() {
      connects += 1;
      return pool.connect();
    },
  });
  const api = createApi(undefined, {
    database,
    workspaceOrigin: origin,
    productSettings: { ...defaultProductSettings, termsVersion },
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...first.options, ...sessionLimits, now: first.now }, provider, accounts),
  });
  onTestFinished(() => api.close());
  api.get("/private/account", ({ principal }) => principal && readOwners(database, principal));
  const call = (token: string, url: string, method: "GET" | "POST" = "GET") =>
    api.inject({ method, url, headers: { authorization: `Bearer ${token}` } });
  return {
    pool,
    accountsAtMint,
    connects: () => connects,
    exchange: (token: string) => call(token, "/private/session/exchange", "POST"),
    navigation: (token: string) => call(token, "/private/session"),
    account: (token: string) => call(token, "/private/account"),
  };
}

test("navigation stays provider-only and refused exchanges never provision an account", async () => {
  const active = clerkFixture(origin);
  const revoked = clerkFixture(origin, "revoked", "revoked", "user_private_revoked");
  const unknown = clerkFixture(origin, "unavailable", "unknown", "user_private_unknown");
  const { navigation, account, exchange, connects, pool } = await setup(active, revoked, unknown);
  expect((await navigation(active.workspaceToken)).statusCode).toBe(204);
  expect(connects()).toBe(0);
  const refused = await Promise.all([
    exchange(revoked.browserToken),
    exchange(unknown.browserToken),
    exchange("invalid"),
  ]);
  expect(connects()).toBe(0);
  const [revokedExchange, unansweredExchange, invalidExchange] = refused;
  for (const response of [revokedExchange, invalidExchange, await account(active.workspaceToken)]) {
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual(privateAccessErrors.unauthorized);
  }
  // Clerk did not answer, so the session is neither confirmed nor refused.
  expect([unansweredExchange.statusCode, unansweredExchange.json()]).toMatchObject([
    503,
    { code: "SERVICE_UNAVAILABLE" },
  ]);
  expect((await accountCount(pool)).rows).toEqual([{ count: 0 }]);
  expect([revoked.minted, unknown.minted]).toEqual([[], []]);
}, 30_000);

async function exchangeAndRead(api: Awaited<ReturnType<typeof setup>>, session: ClerkFixture) {
  const grant = await api.exchange(session.browserToken);
  expect(grant.statusCode).toBe(200);
  expect(grant.json()).toEqual({
    token: session.workspaceToken,
    maxAgeSeconds: sessionLimits.customerMaxAgeSeconds,
  });
  const response = await api.account(session.workspaceToken);
  expect(response.statusCode).toBe(200);
  const account = api.accountsAtMint.get(session.sessionId);
  const userId = userIdSchema.parse(account?.userId);
  const tenantId = tenantIdSchema.parse(account?.tenantId);
  expect(response.json()).toEqual({
    principal: { userId, tenantId, sessionExpiresAt: fixtureSessionExpiry },
    owners: [{ id: userId, terms_version: termsVersion }],
  });
  return { userId, tenantId };
}

test("the exchange provisions before minting and the principal follows the mapped tenant", async () => {
  const first = clerkFixture(origin, "active", "first", "user_private_first");
  const second = clerkFixture(origin, "active", "second", "user_private_second");
  const repeat = clerkFixture(origin, "active", "repeat", first.subject);
  const api = await setup(first, second, repeat);

  const firstAccount = await exchangeAndRead(api, first);
  const secondAccount = await exchangeAndRead(api, second);
  expect(await exchangeAndRead(api, repeat)).toEqual(firstAccount);
  expect(secondAccount.tenantId).not.toBe(firstAccount.tenantId);
  expect(secondAccount.userId).not.toBe(firstAccount.userId);
  expect((await accountCount(api.pool)).rows).toEqual([{ count: 2 }]);

  first.setSessionStatus("revoked");
  const response = await api.account(first.workspaceToken);
  expect(response.statusCode).toBe(401);
  expect(response.json()).toEqual(privateAccessErrors.unauthorized);
}, 30_000);

/** Signs up by email, then signs in with Google on the same address, and returns the Clerk user behind each. */
function emailThenGoogleSubjects() {
  const clerk = createClerkFrontendApi(origin);
  const post = (pathname: string, form: Record<string, string>) =>
    clerk.handle({ method: "POST", pathname, form: new URLSearchParams(form) }).json;
  const sessionSubject = () => {
    const { jwt } = z.object({ jwt: z.string() }).parse(post("/v1/client/sessions/sess_new/tokens", {}));
    const claims: unknown = JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString());
    return z.object({ sub: z.string() }).parse(claims).sub;
  };
  post("/v1/client/sign_ups", { email_address: newCustomer });
  post("/v1/client/sign_ups/sua_fixture/attempt_verification", { code: fixtureCodes.valid });
  const email = sessionSubject();
  post("/v1/client/sessions", {});
  clerk.useGoogleOutcome("new");
  post("/v1/client/sign_ins", { strategy: "oauth_google", redirect_url: `${origin}/sign-in/google` });
  clerk.handle({ method: "GET", pathname: "/fixture/google", form: new URLSearchParams() });
  return { email, google: sessionSubject() };
}

test("an email sign-up and a later Google sign-in with the same address open one account", async () => {
  const subjects = emailThenGoogleSubjects();
  const emailSession = clerkFixture(origin, "active", "email", subjects.email);
  const googleSession = clerkFixture(origin, "active", "google", subjects.google);
  const api = await setup(emailSession, googleSession);
  const account = await exchangeAndRead(api, emailSession);
  expect(await exchangeAndRead(api, googleSession)).toEqual(account);
  expect((await accountCount(api.pool)).rows).toEqual([{ count: 1 }]);
}, 30_000);

test("passes the injected clock to provisionAccount instead of reading wall time", async () => {
  const fixed = new Date("2026-12-28T09:15:00.000Z");
  const seen: Date[] = [];
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const store = createMemoryPublicSettingsStore(defaultProductSettings);
  const trackingDatabase: Database = {
    ...database,
    provisionAccount(input) {
      seen.push(input.now);
      return database.provisionAccount(input);
    },
  };
  try {
    const directory = createAccountDirectory(trackingDatabase, store, () => fixed);
    await directory.provision({
      provider: "clerk",
      subject: providerSubjectSchema.parse(clerkFixture(origin, "active", "clk", "user_clk").subject),
    });
    expect(seen).toEqual([fixed]);
  } finally {
    await database.close();
  }
}, 30_000);
