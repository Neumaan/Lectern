import { privateSessionExchangePath } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import type { ConfigPermission } from "@acme/authz";
import { defaultProductSettings } from "@acme/config";
import { changeStaffGrant, createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { tenantIdSchema, type UserId } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createAccountDirectory } from "./account-directory.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";
import { createRuntimeSettingsService } from "./runtime-settings-service.ts";
import { createStaffAuthorizer } from "./staff-authorization.ts";

const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const issuedAt = Date.parse("2026-12-28T10:00:00Z");
const requestId = "staff-authorization";
const budgets = loadOutboundBudgets({});

function clerk(name: string, secondFactorMinutes: number) {
  return clerkFixture(origin, "active", name, `user_${name}`, {
    fva: [5, secondFactorMinutes],
    iat: issuedAt / 1_000,
  });
}

async function setup(...sessions: ReturnType<typeof clerk>[]) {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const publicCopy = createMemoryPublicSettingsStore(defaultProductSettings);
  const accounts = createAccountDirectory(database, publicCopy);
  let clock = issuedAt;
  const now = () => new Date(clock);
  const auth = createClerkWorkspaceAuth(
    { ...clerkFixture(origin).options, ...budgets.workspaceSession, now },
    clerkFixtureProvider(...sessions),
    accounts,
  );
  const authorize = createStaffAuthorizer(database, auth, { operationsTenantId, ...budgets.staffAuthorization });
  const service = createRuntimeSettingsService({ database, publicCopy });
  const api = createApi(undefined, { database, workspaceAuth: () => auth });
  const unmounted = createApi();
  onTestFinished(async () => {
    await Promise.all([api.close(), unmounted.close()]);
  });

  api.post("/staff-test/publish", async (request, reply) => {
    const actor = await authorize(request.headers.authorization, "config:publish");
    return actor ? service.publish(actor, request.body) : reply.callNotFound();
  });
  api.get("/staff-test/history", async (request, reply) => {
    const actor = await authorize(request.headers.authorization, "config:history");
    return actor ? service.getHistory(actor) : reply.callNotFound();
  });
  const permissions = {
    rollback: "config:rollback",
    repair: "config:repair",
    readiness: "ops:readiness",
  } as const;
  for (const [action, permission] of Object.entries(permissions)) {
    api.get(`/staff-test/access/${action}`, async (request, reply) => {
      const actor = await authorize(request.headers.authorization, permission);
      return actor ? reply.code(204).send() : reply.callNotFound();
    });
  }

  async function changeGrants(userId: UserId, action: "grant" | "revoke", ...permissions: ConfigPermission[]) {
    await pool.query("RESET ROLE");
    try {
      await database.withTenant(operationsTenantId, async (tx) => {
        for (const permission of permissions) {
          await changeStaffGrant(tx, { userId, permission, action, reason: "Access review", now: now() });
        }
      });
    } finally {
      await pool.query("SET ROLE slides_app");
    }
  }

  const headers = (token: string) => ({ authorization: `Bearer ${token}`, "x-request-id": requestId });
  return {
    changeGrants,
    setAge: (seconds: number) => {
      clock = issuedAt + seconds * 1_000;
    },
    async signIn(session: ReturnType<typeof clerk>) {
      const grant = await api.inject({
        method: "POST",
        url: privateSessionExchangePath,
        headers: headers(session.browserToken),
      });
      expect(grant.statusCode).toBe(200);
      expect(grant.json()).toMatchObject({ token: session.workspaceToken });
      const account = await database.resolveAccount({ provider: "clerk", subject: session.subject });
      if (account === undefined) throw new Error("The fixture account was not provisioned");
      return account.userId;
    },
    missingHistory: (token: string) => unmounted.inject({ url: "/staff-test/history", headers: headers(token) }),
    access: (token: string, action: string) =>
      api.inject({ url: `/staff-test/${action}`, headers: headers(token) }),
    publish: (token: string, version: number) =>
      api.inject({
        method: "POST",
        url: "/staff-test/publish",
        headers: headers(token),
        payload: {
          expectedVersion: version,
          idempotencyKey: `publish-${version}`,
          settings: { ...defaultProductSettings, appName: `Brand ${version + 1}` },
        },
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
  expect(denied.statusCode).toBe(404);
  expect(denied.body).toBe(missing.body);
  await api.changeGrants(firstUser, "revoke", "config:history");
  const revoked = await api.access(first.workspaceToken, "history");
  expect(revoked.statusCode).toBe(404);
  expect(revoked.body).toBe(denied.body);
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
