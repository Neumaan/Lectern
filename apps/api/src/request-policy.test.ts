import { expect, test } from "vitest";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { changeStaffGrant } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import {
  approvedClerkToken,
  clerkFixture,
  clerkFixtureProvider,
  fixedClerkClock,
  frontendClerkToken,
} from "../../../tests/fakes/clerk.ts";
import {
  createMigratedPgliteDatabase,
  createMigratedPglitePool,
} from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createDatabase, parseAppDatabaseEnv } from "@acme/db";

const sessionLimits = loadOutboundBudgets({}).workspaceSession;

test("private preflight admits the configured workspace and rejects other origins", async () => {
  const workspaceOrigin = "https://app.example.test";
  const api = createApi(undefined, { workspaceOrigin });
  try {
    const preflight = (origin: string) =>
      api.inject({ method: "OPTIONS", url: "/private/session", headers: { origin } });
    const allowed = await preflight(workspaceOrigin);
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers["access-control-allow-origin"]).toBe(workspaceOrigin);
    expect(allowed.headers["access-control-allow-headers"]).toBe("authorization, content-type");
    expect(allowed.headers["cache-control"]).toBe("no-store");

    const denied = await preflight(`${workspaceOrigin}.example`);
    expect(denied.statusCode).toBe(403);
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
    expect(denied.headers["cache-control"]).toBe("no-store");
  } finally {
    await api.close();
  }
});

test("the workspace server exchanges a fresh browser session for a workspace session", async () => {
  const workspaceOrigin = "https://app.example.test";
  const clerk = clerkFixture(workspaceOrigin);
  const api = createApi(undefined, {
    workspaceOrigin,
    database: await createMigratedPgliteDatabase({ useRuntimeRole: true }),
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...clerk.options, ...sessionLimits, now: clerk.now }, clerk.provider, accounts),
  });
  try {
    const exchange = (authorization: string, origin?: string) =>
      api.inject({
        method: "POST",
        url: "/private/session/exchange",
        headers: origin === undefined ? { authorization } : { authorization, origin },
      });
    const granted = await exchange(`Bearer ${frontendClerkToken(workspaceOrigin)}`);
    expect(granted.statusCode).toBe(200);
    expect(granted.headers["cache-control"]).toBe("no-store");
    expect(granted.json()).toEqual({ token: approvedClerkToken, maxAgeSeconds: 604_800 });

    const fromBrowser = await exchange(`Bearer ${frontendClerkToken(workspaceOrigin)}`, workspaceOrigin);
    const missing = await api.inject({
      method: "GET",
      url: "/private/missing",
      headers: { authorization: `Bearer ${approvedClerkToken}` },
    });
    expect(fromBrowser.statusCode).toBe(404);
    expect(fromBrowser.json()).toEqual(missing.json());

    const reused = await exchange(`Bearer ${approvedClerkToken}`);
    const signedOut = await exchange("Bearer invalid");
    expect(reused.statusCode).toBe(401);
    expect(signedOut.statusCode).toBe(401);
    expect(reused.json()).toEqual({ code: "UNAUTHORIZED", message: "Authentication required." });
    expect(clerk.minted).toEqual([28_800]);
  } finally {
    await api.close();
  }
}, 30_000);

test("revokes a live session server-to-server and rejects replay on session check and private RPC", async () => {
  const workspaceOrigin = "https://app.example.test";
  const clerk = clerkFixture(workspaceOrigin);
  const api = createApi(undefined, {
    workspaceOrigin,
    database: await createMigratedPgliteDatabase({ useRuntimeRole: true }),
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...clerk.options, ...sessionLimits }, clerk.provider, accounts),
  });
  try {
    const granted = await api.inject({
      method: "POST",
      url: "/private/session/exchange",
      headers: { authorization: `Bearer ${clerk.browserToken}` },
    });
    expect(granted.statusCode).toBe(200);
    const authorization = `Bearer ${clerk.workspaceToken}`;

    const fromBrowser = await api.inject({
      method: "POST",
      url: "/private/session/revoke",
      headers: { authorization, origin: workspaceOrigin },
    });
    expect(fromBrowser.statusCode).toBe(404);
    expect(clerk.revoked).toEqual([]);

    const revoked = await api.inject({
      method: "POST",
      url: "/private/session/revoke",
      headers: { authorization },
    });
    expect(revoked.statusCode).toBe(204);
    expect(clerk.revoked).toEqual([clerk.sessionId]);

    const checkAfter = await api.inject({
      method: "GET",
      url: "/private/session",
      headers: { authorization },
    });
    const rpcAfter = await api.inject({
      method: "POST",
      url: "/private/rpc/account/preferences/get",
      headers: { authorization },
      payload: {},
    });
    expect(checkAfter.statusCode).toBe(401);
    expect(rpcAfter.statusCode).toBe(401);
    expect(rpcAfter.json()).toEqual({ code: "UNAUTHORIZED", message: "Authentication required." });

    const anonymousBrowser = await api.inject({
      method: "POST",
      url: "/private/session/revoke",
      headers: { authorization, origin: workspaceOrigin },
    });
    expect(anonymousBrowser.statusCode).toBe(401);
  } finally {
    await api.close();
  }
}, 30_000);

test("with a fixed clock past expiry, session check and private procedures answer 401 before any database query", async () => {
  const workspaceOrigin = "https://app.example.test";
  const iat = Date.parse("2026-12-28T10:00:00.000Z") / 1_000;
  const exp = iat + 60;
  const clerk = clerkFixture(workspaceOrigin, "active", "expired", "user_expired", undefined, {
    iat,
    exp,
    now: fixedClerkClock((exp + 1) * 1_000),
  });
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  let accountQueries = 0;
  let tenantQueries = 0;
  const originalWithTenant: typeof database.withTenant = database.withTenant.bind(database);
  database.withTenant = (tenantId, work) => {
    tenantQueries += 1;
    return originalWithTenant(tenantId, work);
  };

  const api = createApi(undefined, {
    workspaceOrigin,
    database,
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...clerk.options, ...sessionLimits, now: clerk.now }, clerk.provider, {
        resolve: (identity) => {
          accountQueries += 1;
          return accounts.resolve(identity);
        },
        provision: (identity) => {
          accountQueries += 1;
          return accounts.provision(identity);
        },
      }),
  });
  try {
    const authorization = `Bearer ${clerk.workspaceToken}`;
    const check = await api.inject({
      method: "GET",
      url: "/private/session",
      headers: { authorization },
    });
    const rpc = await api.inject({
      method: "POST",
      url: "/private/rpc/account/preferences/get",
      headers: { authorization },
      payload: {},
    });
    expect(check.statusCode).toBe(401);
    expect(rpc.statusCode).toBe(401);
    expect(rpc.json()).toEqual({ code: "UNAUTHORIZED", message: "Authentication required." });
    expect(accountQueries).toBe(0);
    expect(tenantQueries).toBe(0);
  } finally {
    await api.close();
  }
}, 30_000);

test("renews customer sessions up to max age, refuses browser origins, max age, revoked and staff sessions", async () => {
  const workspaceOrigin = "https://app.example.test";
  const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
  const startSeconds = Date.parse("2026-12-20T00:00:00.000Z") / 1_000;
  const maxAge = sessionLimits.customerMaxAgeSeconds;
  const staffLifetime = 14_400;
  const customer = clerkFixture(workspaceOrigin, "active", "cust", "user_cust", undefined, {
    createdAt: startSeconds,
    iat: startSeconds,
    exp: startSeconds + sessionLimits.lifetimeSeconds,
  });
  const staff = clerkFixture(workspaceOrigin, "active", "staff", "user_staff", undefined, {
    createdAt: startSeconds,
    iat: startSeconds,
    exp: startSeconds + staffLifetime,
  });
  let clockSeconds = startSeconds;
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const api = createApi(undefined, {
    workspaceOrigin,
    database,
    staffAuthorization: { operationsTenantId, staffSecondFactorMaxAgeSeconds: 900 },
    workspaceAuth: (accounts, isStaff) =>
      createClerkWorkspaceAuth(
        {
          ...customer.options,
          ...sessionLimits,
          staffLifetimeSeconds: staffLifetime,
          isStaff,
          now: () => new Date(clockSeconds * 1_000),
        },
        clerkFixtureProvider(customer, staff),
        accounts,
      ),
  });
  try {
    const customerGrant = await api.inject({
      method: "POST",
      url: "/private/session/exchange",
      headers: { authorization: `Bearer ${customer.browserToken}` },
    });
    expect(customerGrant.statusCode).toBe(200);
    expect(customerGrant.json()).toEqual({ token: customer.workspaceToken, maxAgeSeconds: maxAge });

    const staffGrant = await api.inject({
      method: "POST",
      url: "/private/session/exchange",
      headers: { authorization: `Bearer ${staff.browserToken}` },
    });
    expect(staffGrant.statusCode).toBe(200);
    const staffAccount = await database.resolveAccount({ provider: "clerk", subject: staff.subject });
    if (staffAccount === undefined) throw new Error("Expected staff account");
    await pool.query("RESET ROLE");
    try {
      await database.withTenant(operationsTenantId, (tx) =>
        changeStaffGrant(tx, {
          userId: staffAccount.userId,
          permission: "config:history",
          action: "grant",
          reason: "Test staff non-renewal",
          now: new Date(clockSeconds * 1_000),
        }),
      );
    } finally {
      await pool.query("SET ROLE slides_app");
    }

    // Staff exchange mints with staffLifetimeSeconds and returns it as Cookie Max-Age.
    const staffReexchange = await api.inject({
      method: "POST",
      url: "/private/session/exchange",
      headers: { authorization: `Bearer ${staff.browserToken}` },
    });
    expect(staffReexchange.statusCode).toBe(200);
    expect(staffReexchange.json()).toEqual({ token: staff.workspaceToken, maxAgeSeconds: staffLifetime });

    // Cross-origin / browser Origin request is refused with 404 when active, 401 when expired/invalid.
    const browserRenew = await api.inject({
      method: "POST",
      url: "/private/session/renew",
      headers: { authorization: `Bearer ${customer.workspaceToken}`, origin: workspaceOrigin },
    });
    expect(browserRenew.statusCode).toBe(404);

    // Staff session never renews (even while active and fresh).
    const staffRenew = await api.inject({
      method: "POST",
      url: "/private/session/renew",
      headers: { authorization: `Bearer ${staff.workspaceToken}` },
    });
    expect(staffRenew.statusCode).toBe(401);
    expect(staffRenew.json()).toEqual({ code: "UNAUTHORIZED", message: "Authentication required." });

    // Advance past customer's token exp but still before customerSessionMaxAgeSeconds.
    clockSeconds = startSeconds + sessionLimits.lifetimeSeconds + 120;
    const expiredCheck = await api.inject({
      method: "GET",
      url: "/private/session",
      headers: { authorization: `Bearer ${customer.workspaceToken}` },
    });
    expect(expiredCheck.statusCode).toBe(401);

    const renewed = await api.inject({
      method: "POST",
      url: "/private/session/renew",
      headers: { authorization: `Bearer ${customer.workspaceToken}` },
    });
    expect(renewed.statusCode).toBe(200);
    expect(renewed.headers["cache-control"]).toBe("no-store");
    const expectedRemaining = maxAge - (sessionLimits.lifetimeSeconds + 120);
    expect(renewed.json()).toEqual({
      token: customer.workspaceToken,
      expiresAt: new Date((clockSeconds + sessionLimits.lifetimeSeconds) * 1_000).toISOString(),
      maxAgeSeconds: expectedRemaining,
    });

    // At customerSessionMaxAgeSeconds: refused.
    clockSeconds = startSeconds + maxAge;
    const atMaxAge = await api.inject({
      method: "POST",
      url: "/private/session/renew",
      headers: { authorization: `Bearer ${customer.workspaceToken}` },
    });
    expect(atMaxAge.statusCode).toBe(401);
    expect(atMaxAge.json()).toEqual({ code: "UNAUTHORIZED", message: "Authentication required." });

    // Revoked Clerk session cannot renew even before max age.
    clockSeconds = startSeconds + 60;
    customer.setSessionStatus("revoked");
    const revokedRenew = await api.inject({
      method: "POST",
      url: "/private/session/renew",
      headers: { authorization: `Bearer ${customer.workspaceToken}` },
    });
    expect(revokedRenew.statusCode).toBe(401);

    const anonBrowser = await api.inject({
      method: "POST",
      url: "/private/session/renew",
      headers: { authorization: `Bearer ${customer.workspaceToken}`, origin: workspaceOrigin },
    });
    expect(anonBrowser.statusCode).toBe(401);
  } finally {
    await api.close();
  }
}, 30_000);

test("revokes all three sessions of a customer, blocks replays of the other two, and leaves another user active", async () => {
  const workspaceOrigin = "https://app.example.test";
  const s1 = clerkFixture(workspaceOrigin, "active", "phone", "user_devices");
  const s2 = clerkFixture(workspaceOrigin, "active", "laptop", "user_devices");
  const s3 = clerkFixture(workspaceOrigin, "active", "tablet", "user_devices");
  const other = clerkFixture(workspaceOrigin, "active", "other", "user_other");
  const provider = clerkFixtureProvider(s1, s2, s3, other);
  const api = createApi(undefined, {
    workspaceOrigin,
    database: await createMigratedPgliteDatabase({ useRuntimeRole: true }),
    workspaceAuth: (accounts) => createClerkWorkspaceAuth({ ...s1.options, ...sessionLimits }, provider, accounts),
  });
  try {
    for (const fixture of [s1, s2, s3, other]) {
      const granted = await api.inject({
        method: "POST",
        url: "/private/session/exchange",
        headers: { authorization: `Bearer ${fixture.browserToken}` },
      });
      expect(granted.statusCode).toBe(200);
    }

    const fromBrowser = await api.inject({
      method: "POST",
      url: "/private/session/revoke-all",
      headers: { authorization: `Bearer ${s1.workspaceToken}`, origin: workspaceOrigin },
    });
    expect(fromBrowser.statusCode).toBe(404);
    expect([s1.revoked, s2.revoked, s3.revoked]).toEqual([[], [], []]);

    const revokedAll = await api.inject({
      method: "POST",
      url: "/private/session/revoke-all",
      headers: { authorization: `Bearer ${s1.workspaceToken}` },
    });
    expect(revokedAll.statusCode).toBe(204);
    expect([s1.revoked, s2.revoked, s3.revoked, other.revoked]).toEqual([
      [s1.sessionId],
      [s2.sessionId],
      [s3.sessionId],
      [],
    ]);

    for (const fixture of [s1, s2, s3]) {
      const check = await api.inject({
        method: "GET",
        url: "/private/session",
        headers: { authorization: `Bearer ${fixture.workspaceToken}` },
      });
      const rpc = await api.inject({
        method: "POST",
        url: "/private/rpc/account/preferences/get",
        headers: { authorization: `Bearer ${fixture.workspaceToken}` },
        payload: {},
      });
      expect(check.statusCode).toBe(401);
      expect(rpc.statusCode).toBe(401);
      expect(rpc.json()).toEqual({ code: "UNAUTHORIZED", message: "Authentication required." });
    }

    const otherCheck = await api.inject({
      method: "GET",
      url: "/private/session",
      headers: { authorization: `Bearer ${other.workspaceToken}` },
    });
    expect(otherCheck.statusCode).toBe(204);
  } finally {
    await api.close();
  }
}, 30_000);
