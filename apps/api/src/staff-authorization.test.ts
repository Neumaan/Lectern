import { staffConsoleAccessPath } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import type { ConfigPermission } from "@acme/authz";
import { defaultProductSettings } from "@acme/config";
import { tenantIdSchema, type UserId } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createAccountDirectory } from "./account-directory.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";
import { createRuntimeSettingsService } from "./runtime-settings-service.ts";
import { createStaffAuthorizer, type StaffAuthorizer } from "./staff-authorization.ts";
import {
  changeFixtureStaffGrants,
  createMigratedAppDatabase,
  exchangeBrowserSession,
  resolveFixtureUserId,
  staffClerkFixture,
} from "./tests/helpers.ts";

const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const issuedAt = Date.parse("2026-12-28T10:00:00Z");
const requestId = "staff-authorization";
const budgets = loadOutboundBudgets({});
const clerk = (name: string, secondFactorMinutes: number) =>
  staffClerkFixture(origin, issuedAt, name, secondFactorMinutes);

function mountStaffTestRoutes(
  api: ReturnType<typeof createApi>,
  authorize: StaffAuthorizer,
  service: ReturnType<typeof createRuntimeSettingsService>,
) {
  api.post("/staff-test/publish", async (request, reply) => {
    const actor = await authorize(request.headers.authorization, {
      permission: "config:publish",
      effect: "change",
    });
    return actor ? service.publish(actor, request.body) : reply.callNotFound();
  });
  api.get("/staff-test/history", async (request, reply) => {
    const actor = await authorize(request.headers.authorization, {
      permission: "config:history",
      effect: "read",
    });
    return actor ? service.getHistory(actor) : reply.callNotFound();
  });
  const requirements = {
    rollback: { permission: "config:rollback", effect: "change" },
    repair: { permission: "config:repair", effect: "change" },
    readiness: { permission: "ops:readiness", effect: "read" },
  } as const;
  for (const [action, requirement] of Object.entries(requirements)) {
    api.get(`/staff-test/access/${action}`, async (request, reply) => {
      const actor = await authorize(request.headers.authorization, requirement);
      return actor ? reply.code(204).send() : reply.callNotFound();
    });
  }
}

const publishPayload = (version: number) => ({
  expectedVersion: version,
  idempotencyKey: `publish-${version}`,
  settings: { ...defaultProductSettings, appName: `Brand ${version + 1}` },
});

type StaffHelperParams = {
  api: ReturnType<typeof createApi>;
  unmounted: ReturnType<typeof createApi>;
  pool: Awaited<ReturnType<typeof createMigratedAppDatabase>>["pool"];
  database: Awaited<ReturnType<typeof createMigratedAppDatabase>>["database"];
  now: () => Date;
  setAge: (seconds: number) => void;
};

const staffHeaders = (token: string) => ({ authorization: `Bearer ${token}`, "x-request-id": requestId });

function buildStaffApiHelpers({ api, unmounted, pool, database, now, setAge }: StaffHelperParams) {
  const grant = (userId: UserId, action: "grant" | "revoke", permissions: ConfigPermission[]) =>
    changeFixtureStaffGrants({
      pool,
      database,
      operationsTenantId,
      userId,
      action,
      permissions,
      reason: "Access review",
      now: now(),
    });
  const signIn = async (session: ReturnType<typeof clerk>) => {
    const res = await exchangeBrowserSession(api, session.browserToken, {
      headers: staffHeaders(session.browserToken),
    });
    expect(res.json()).toMatchObject({ token: session.workspaceToken });
    return resolveFixtureUserId(database, session.subject);
  };
  return {
    setAge,
    signIn,
    changeGrants: (userId: UserId, action: "grant" | "revoke", ...permissions: ConfigPermission[]) =>
      grant(userId, action, permissions),
    missingHistory: (token: string) =>
      unmounted.inject({ url: "/staff-test/history", headers: staffHeaders(token) }),
    access: (token: string, action: string) =>
      api.inject({ url: `/staff-test/${action}`, headers: staffHeaders(token) }),
    publish: (token: string, version: number) =>
      api.inject({
        method: "POST",
        url: "/staff-test/publish",
        headers: staffHeaders(token),
        payload: publishPayload(version),
      }),
  };
}

async function setup(...sessions: ReturnType<typeof clerk>[]) {
  const { pool, database } = await createMigratedAppDatabase();
  const publicCopy = createMemoryPublicSettingsStore(defaultProductSettings);
  let clock = issuedAt;
  const now = () => new Date(clock);
  const auth = createClerkWorkspaceAuth(
    { ...clerkFixture(origin).options, ...budgets.workspaceSession, now },
    clerkFixtureProvider(...sessions),
    createAccountDirectory(database, publicCopy, now),
  );
  const { authorize } = createStaffAuthorizer(database, auth, {
    operationsTenantId,
    ...budgets.staffAuthorization,
  });
  const api = createApi(undefined, {
    database,
    workspaceOrigin: origin,
    workspaceAuth: () => auth,
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
  });
  const unmounted = createApi();
  onTestFinished(async () => {
    await Promise.all([api.close(), unmounted.close()]);
  });
  mountStaffTestRoutes(api, authorize, createRuntimeSettingsService({ database, publicCopy }));
  return {
    instance: api,
    ...buildStaffApiHelpers({
      api,
      unmounted,
      pool,
      database,
      now,
      setAge: (s) => void (clock = issuedAt + s * 1_000),
    }),
  };
}

test("staff sessions write one operations history, and revocation hides it on the next request", async () => {
  const first = clerk("first", 0);
  const second = clerk("second", 0);
  const customer = clerk("customer", 0);
  const api = await setup(first, second, customer);
  const firstUser = await api.signIn(first);
  const secondUser = await api.signIn(second);
  await api.signIn(customer);
  await api.changeGrants(firstUser, "grant", "config:publish", "config:history");
  await api.changeGrants(secondUser, "grant", "config:publish");

  expect((await api.publish(first.workspaceToken, 0)).json()).toMatchObject({ resultingVersion: 1 });
  expect((await api.publish(second.workspaceToken, 1)).json()).toMatchObject({ resultingVersion: 2 });
  expect((await api.access(first.workspaceToken, "history")).json()).toMatchObject({
    audit: [{ actorId: secondUser }, { actorId: firstUser }],
  });

  const missing = await api.missingHistory(customer.workspaceToken);
  const denied = await api.access(customer.workspaceToken, "history");
  expect([denied.statusCode, denied.body]).toEqual([404, missing.body]);
  await api.changeGrants(firstUser, "revoke", "config:history");
  const revoked = await api.access(first.workspaceToken, "history");
  expect([revoked.statusCode, revoked.body]).toEqual([404, denied.body]);
}, 30_000);

test("admits a Staff member to the console with any Staff permission, with or without a Second factor", async () => {
  const staff = clerk("readinessonly", 120);
  const missingFactor = clerk("consolemissingfactor", -1);
  const customer = clerk("consolecustomer", 0);
  const { signIn, changeGrants, instance } = await setup(staff, missingFactor, customer);
  const consoleAccess = (headers: Record<string, string> = {}) =>
    instance.inject({ url: staffConsoleAccessPath, headers });
  const staffUser = await signIn(staff);
  await changeGrants(staffUser, "grant", "ops:readiness");
  const missingFactorUser = await signIn(missingFactor);
  await changeGrants(missingFactorUser, "grant", "config:history");
  await signIn(customer);

  const allowed = await consoleAccess(staffHeaders(staff.workspaceToken));
  expect([allowed.statusCode, allowed.body, allowed.headers["cache-control"]]).toEqual([204, "", "no-store"]);
  const fromBrowser = await consoleAccess({ ...staffHeaders(staff.workspaceToken), origin });
  expect([fromBrowser.statusCode, fromBrowser.headers["access-control-allow-origin"]]).toEqual([403, undefined]);
  // The console asks this staff member for the second factor, so it must open.
  expect((await consoleAccess(staffHeaders(missingFactor.workspaceToken))).statusCode).toBe(204);
  await changeGrants(staffUser, "revoke", "ops:readiness");
  await changeGrants(missingFactorUser, "revoke", "config:history");
  const anonymous = await consoleAccess();
  expect([anonymous.statusCode, anonymous.headers["cache-control"]]).toEqual([404, "no-store"]);
  for (const session of [staff, missingFactor, customer]) {
    const denied = await consoleAccess(staffHeaders(session.workspaceToken));
    expect([denied.statusCode, denied.body]).toEqual([404, anonymous.body]);
  }
}, 30_000);

test("staff permissions are checked before the second-factor gate, which ages without a new token", async () => {
  const staff = clerk("staff", 14);
  const missingFactor = clerk("missingfactor", -1);
  const api = await setup(staff, missingFactor);
  const staffUser = await api.signIn(staff);
  const missingFactorUser = await api.signIn(missingFactor);
  await api.changeGrants(
    staffUser,
    "grant",
    "config:publish",
    "config:history",
    "config:rollback",
    "config:repair",
    "ops:readiness",
  );
  await api.changeGrants(missingFactorUser, "grant", "config:history");
  expect((await api.publish(missingFactor.workspaceToken, 0)).statusCode).toBe(404);

  api.setAge(59);
  expect((await api.publish(staff.workspaceToken, 0)).statusCode).toBe(200);
  expect((await api.access(staff.workspaceToken, "access/rollback")).statusCode).toBe(204);
  expect((await api.access(staff.workspaceToken, "access/repair")).statusCode).toBe(204);
  api.setAge(61);
  const failures = [
    await api.publish(staff.workspaceToken, 1),
    await api.access(staff.workspaceToken, "access/rollback"),
    await api.access(staff.workspaceToken, "access/repair"),
    await api.access(missingFactor.workspaceToken, "history"),
  ];
  for (const response of failures) {
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ code: "REVERIFICATION_REQUIRED", requestId });
  }
  expect((await api.access(staff.workspaceToken, "history")).json()).toMatchObject({
    audit: [{ actorId: staffUser }],
  });
  expect((await api.access(staff.workspaceToken, "access/readiness")).statusCode).toBe(204);
}, 30_000);
