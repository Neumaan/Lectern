import { privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth, type Principal } from "@acme/auth";
import { defaultProductSettings } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv, resolveAccount, type Database, type DatabasePool } from "@acme/db";
import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider, fixtureSessionExpiry } from "../../../tests/fakes/clerk.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";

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
  for (const response of [...refused, await account(active.workspaceToken)]) {
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual(privateAccessErrors.unauthorized);
  }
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
