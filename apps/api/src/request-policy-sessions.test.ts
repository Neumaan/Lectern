import { privateSessionRenewFailureHeader, privateSessionReverifyPath } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { changeStaffGrant } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import {
  createMigratedAppDatabase,
  exchangeBrowserSession,
  resolveFixtureUserId,
  withOwnerRole,
} from "./tests/helpers.ts";

const workspaceOrigin = "https://app.example.test";
const sessionLimits = loadOutboundBudgets({}).workspaceSession;
const unauthorizedBody = { code: "UNAUTHORIZED", message: "Authentication required." };
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const startSeconds = Date.parse("2026-12-20T00:00:00.000Z") / 1_000;
const staffLifetime = 14_400;

const sendSession = (
  api: ReturnType<typeof createApi>,
  method: "GET" | "POST",
  url: string,
  headers: Record<string, string>,
) => api.inject({ method, url, headers });

function makeRenewalFixtures() {
  const customer = clerkFixture(workspaceOrigin, "active", "cust", "user_cust", undefined, {
    createdAt: startSeconds,
    iat: startSeconds,
    exp: startSeconds + sessionLimits.lifetimeSeconds,
  });
  const staff = clerkFixture(
    workspaceOrigin,
    "active",
    "staff",
    "user_staff",
    { iat: startSeconds, fva: [0, 0] },
    {
      createdAt: startSeconds,
      iat: startSeconds,
      exp: startSeconds + staffLifetime,
    },
  );
  return { customer, staff };
}

async function grantHistoryToStaff(
  pool: Awaited<ReturnType<typeof createMigratedAppDatabase>>["pool"],
  database: Awaited<ReturnType<typeof createMigratedAppDatabase>>["database"],
  subject: string,
  now: Date,
) {
  const staffUserId = await resolveFixtureUserId(database, subject);
  await withOwnerRole(pool, () =>
    database.withTenant(operationsTenantId, (tx) =>
      changeStaffGrant(tx, {
        userId: staffUserId,
        permission: "config:history",
        action: "grant",
        reason: "Test staff non-renewal",
        now,
      }),
    ),
  );
}

async function setupRenewalHarness() {
  const { customer, staff } = makeRenewalFixtures();
  let clockSeconds = startSeconds;
  const { pool, database } = await createMigratedAppDatabase();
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
          staffSecondFactorMaxAgeSeconds: 900,
          isStaff,
          now: () => new Date(clockSeconds * 1_000),
        },
        clerkFixtureProvider(customer, staff),
        accounts,
      ),
  });
  onTestFinished(() => api.close());
  const customerGrant = await exchangeBrowserSession(api, customer.browserToken);
  expect(customerGrant.json()).toEqual({
    token: customer.workspaceToken,
    maxAgeSeconds: sessionLimits.customerMaxAgeSeconds,
  });
  await exchangeBrowserSession(api, staff.browserToken);
  await grantHistoryToStaff(pool, database, staff.subject, new Date(clockSeconds * 1_000));
  return { api, customer, staff, setClock: (s: number) => void (clockSeconds = s) };
}

test("renews customer sessions up to max age and refuses staff and browser-origin renewals", async () => {
  const { api, customer, staff, setClock } = await setupRenewalHarness();
  const maxAge = sessionLimits.customerMaxAgeSeconds;
  const staffGrant = await exchangeBrowserSession(api, staff.browserToken);
  expect(staffGrant.json()).toEqual({ token: staff.workspaceToken, maxAgeSeconds: staffLifetime });
  const browser = await sendSession(api, "POST", "/private/session/renew", {
    authorization: `Bearer ${customer.workspaceToken}`,
    origin: workspaceOrigin,
  });
  expect(browser.statusCode).toBe(404);
  const staffRenew = await sendSession(api, "POST", "/private/session/renew", {
    authorization: `Bearer ${staff.workspaceToken}`,
  });
  expect([staffRenew.statusCode, staffRenew.headers[privateSessionRenewFailureHeader], staffRenew.json()]).toEqual(
    [401, "staff_non_renewable", unauthorizedBody],
  );
  const renewAt = startSeconds + sessionLimits.lifetimeSeconds + 120;
  setClock(renewAt);
  const expired = await sendSession(api, "GET", "/private/session", {
    authorization: `Bearer ${customer.workspaceToken}`,
  });
  expect(expired.statusCode).toBe(401);
  const renewed = await sendSession(api, "POST", "/private/session/renew", {
    authorization: `Bearer ${customer.workspaceToken}`,
  });
  expect([renewed.statusCode, renewed.headers["cache-control"], renewed.json()]).toEqual([
    200,
    "no-store",
    {
      token: customer.workspaceToken,
      expiresAt: new Date((renewAt + sessionLimits.lifetimeSeconds) * 1_000).toISOString(),
      maxAgeSeconds: maxAge - (sessionLimits.lifetimeSeconds + 120),
    },
  ]);
}, 30_000);

test("refreshes a Staff member's factor proof without extending the workspace session", async () => {
  const { api, customer, staff, setClock } = await setupRenewalHarness();
  setClock(startSeconds + 60);
  const reverify = (payload: Record<string, unknown>, bearer: string, origin?: string) =>
    api.inject({
      method: "POST",
      url: privateSessionReverifyPath,
      headers: { authorization: `Bearer ${bearer}`, ...(origin === undefined ? {} : { origin }) },
      payload,
    });
  const previousMints = [...staff.minted];
  const browser = await reverify({ token: staff.browserToken }, staff.workspaceToken, workspaceOrigin);
  expect(browser.statusCode).toBe(404);
  const outcomes = [
    await reverify({ token: staff.browserToken, extra: true }, staff.workspaceToken),
    await reverify({ token: customer.browserToken }, staff.workspaceToken),
    await reverify({ token: customer.browserToken }, customer.workspaceToken),
  ];
  for (const outcome of outcomes) {
    expect([outcome.statusCode, outcome.json()]).toEqual([401, unauthorizedBody]);
  }
  expect(staff.minted).toEqual(previousMints);

  const verified = await reverify({ token: staff.browserToken }, staff.workspaceToken);
  const remaining = staffLifetime - 60;
  expect([verified.statusCode, verified.headers["cache-control"], verified.json()]).toEqual([
    200,
    "no-store",
    { token: staff.workspaceToken, maxAgeSeconds: remaining },
  ]);
  expect(staff.minted).toEqual([...previousMints, remaining]);
}, 30_000);

test("refuses renewal at max age, after revocation, or for an anonymous browser origin", async () => {
  const { api, customer, setClock } = await setupRenewalHarness();
  setClock(startSeconds + sessionLimits.customerMaxAgeSeconds);
  const atMaxAge = await sendSession(api, "POST", "/private/session/renew", {
    authorization: `Bearer ${customer.workspaceToken}`,
  });
  expect([atMaxAge.statusCode, atMaxAge.headers[privateSessionRenewFailureHeader], atMaxAge.json()]).toEqual([
    401,
    "max_age_reached",
    unauthorizedBody,
  ]);
  setClock(startSeconds + 60);
  customer.setSessionStatus("revoked");
  const revoked = await sendSession(api, "POST", "/private/session/renew", {
    authorization: `Bearer ${customer.workspaceToken}`,
  });
  const anonBrowser = await sendSession(api, "POST", "/private/session/renew", {
    authorization: `Bearer ${customer.workspaceToken}`,
    origin: workspaceOrigin,
  });
  expect([revoked.statusCode, anonBrowser.statusCode]).toEqual([401, 401]);
  expect([
    revoked.headers[privateSessionRenewFailureHeader],
    anonBrowser.headers[privateSessionRenewFailureHeader],
  ]).toEqual([undefined, undefined]);
}, 30_000);

async function setupMultiDeviceApi() {
  const sessions = [
    clerkFixture(workspaceOrigin, "active", "phone", "user_devices"),
    clerkFixture(workspaceOrigin, "active", "laptop", "user_devices"),
    clerkFixture(workspaceOrigin, "active", "tablet", "user_devices"),
  ];
  const other = clerkFixture(workspaceOrigin, "active", "other", "user_other");
  const provider = clerkFixtureProvider(...sessions, other);
  const api = createApi(undefined, {
    workspaceOrigin,
    database: await createMigratedPgliteDatabase({ useRuntimeRole: true }),
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...other.options, ...sessionLimits, now: other.now }, provider, accounts),
  });
  onTestFinished(() => api.close());
  for (const fixture of [...sessions, other]) await exchangeBrowserSession(api, fixture.browserToken);
  return { api, sessions, other };
}

test("revokes all three sessions of a customer, blocks replays, and leaves another user active", async () => {
  const { api, sessions, other } = await setupMultiDeviceApi();
  const [s1, s2, s3] = sessions;
  if (!s1 || !s2 || !s3) throw new Error("Expected three fixture sessions");
  const browser = await sendSession(api, "POST", "/private/session/revoke-all", {
    authorization: `Bearer ${s1.workspaceToken}`,
    origin: workspaceOrigin,
  });
  expect([browser.statusCode, s1.revoked, s2.revoked, s3.revoked]).toEqual([404, [], [], []]);
  const revokedAll = await sendSession(api, "POST", "/private/session/revoke-all", {
    authorization: `Bearer ${s1.workspaceToken}`,
  });
  expect([revokedAll.statusCode, s1.revoked, s2.revoked, s3.revoked, other.revoked]).toEqual([
    204,
    [s1.sessionId],
    [s2.sessionId],
    [s3.sessionId],
    [],
  ]);
  for (const fixture of sessions) {
    const headers = { authorization: `Bearer ${fixture.workspaceToken}` };
    const check = await sendSession(api, "GET", "/private/session", headers);
    const rpc = await api.inject({
      method: "POST",
      url: "/private/rpc/account/preferences/get",
      headers,
      payload: {},
    });
    expect([check.statusCode, rpc.statusCode, rpc.json()]).toEqual([401, 401, unauthorizedBody]);
  }
  const otherCheck = await sendSession(api, "GET", "/private/session", {
    authorization: `Bearer ${other.workspaceToken}`,
  });
  expect(otherCheck.statusCode).toBe(204);
}, 30_000);
