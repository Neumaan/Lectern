import { privateSessionExchangePath } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import type { ConfigPermission } from "@acme/authz";
import { defaultProductSettings } from "@acme/config";
import { changeStaffGrant, createDatabase, parseAppDatabaseEnv, type DatabasePool } from "@acme/db";
import { tenantIdSchema, type UserId } from "@acme/ids";
import { get, type IncomingHttpHeaders } from "node:http";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createStalledPostgres } from "../../../tests/fakes/stalled-postgres.ts";
import { createAccountDirectory } from "./account-directory.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";

const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const issuedAt = Date.parse("2026-12-28T10:00:00Z");
const budgets = loadOutboundBudgets({});

function clerk(name: string, secondFactorMinutes: number) {
  return clerkFixture(origin, "active", name, `user_${name}`, {
    fva: [5, secondFactorMinutes],
    iat: issuedAt / 1_000,
  });
}

function requestProbe(url: string, headers?: Record<string, string>) {
  return new Promise<{ status: number | undefined; headers: IncomingHttpHeaders; body: string }>(
    (resolve, reject) => {
      const options = { agent: false as const, headers, signal: AbortSignal.timeout(10_000) };
      get(url, options, (response) => {
        const chunks: string[] = [];
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () => {
          resolve({ status: response.statusCode, headers: response.headers, body: chunks.join("") });
        });
      }).on("error", reject);
    },
  );
}

async function requestDuringDrain(url: string) {
  try {
    return (await requestProbe(`${url}/healthz`)).status;
  } catch (error) {
    if (error instanceof Error && "code" in error) return error.code;
    throw error;
  }
}

async function setupReadiness(
  sessions: ReturnType<typeof clerk>[],
  configure?: (api: ReturnType<typeof createApi>) => void,
) {
  const rawPool = await createMigratedPglitePool({ useRuntimeRole: true });
  let failReadiness = false;
  let readinessCalls = 0;
  const pool: DatabasePool = {
    connect: () => rawPool.connect(),
    query: (sql) => {
      if (sql === "SELECT 1") {
        readinessCalls += 1;
        if (failReadiness) return Promise.reject(new Error("connection dropped"));
      }
      return rawPool.query(sql);
    },
    end: () => rawPool.end(),
  };
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const publicCopy = createMemoryPublicSettingsStore(defaultProductSettings);
  const accounts = createAccountDirectory(database, publicCopy);
  const now = () => new Date(issuedAt);
  const auth = createClerkWorkspaceAuth(
    { ...clerkFixture(origin).options, ...budgets.workspaceSession, now },
    clerkFixtureProvider(...sessions),
    accounts,
  );
  const api = createApi(undefined, {
    database,
    workspaceAuth: () => auth,
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
  });
  configure?.(api);
  onTestFinished(async () => {
    await api.close();
  });

  async function grant(userId: UserId, ...permissions: ConfigPermission[]) {
    await rawPool.query("RESET ROLE");
    try {
      await database.withTenant(operationsTenantId, async (tx) => {
        for (const permission of permissions) {
          await changeStaffGrant(tx, {
            userId,
            permission,
            action: "grant",
            reason: "Readiness check test",
            now: now(),
          });
        }
      });
    } finally {
      await rawPool.query("SET ROLE slides_app");
    }
  }

  async function signIn(session: ReturnType<typeof clerk>) {
    const response = await api.inject({
      method: "POST",
      url: privateSessionExchangePath,
      headers: { authorization: `Bearer ${session.browserToken}` },
    });
    expect(response.statusCode).toBe(200);
    const account = await database.resolveAccount({ provider: "clerk", subject: session.subject });
    if (account === undefined) throw new Error("The fixture account was not provisioned");
    return account.userId;
  }

  return {
    api,
    rawPool,
    grant,
    signIn,
    readinessCalls: () => readinessCalls,
    setReadinessUnavailable: (value: boolean) => {
      failReadiness = value;
    },
  };
}

test("liveness and unauthenticated readiness requests leave the database untouched", async () => {
  const endpoint = await createStalledPostgres("startup");
  const database = createDatabase({
    ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
    appUrl: endpoint.url,
    connectTimeoutMs: 200,
  });
  const auth = createClerkWorkspaceAuth(
    { ...clerkFixture(origin).options, ...budgets.workspaceSession, now: () => new Date(issuedAt) },
    clerkFixtureProvider(),
    createAccountDirectory(database, createMemoryPublicSettingsStore(defaultProductSettings)),
  );
  const api = createApi(undefined, {
    database,
    workspaceAuth: () => auth,
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
  });
  try {
    const liveness = await api.inject("/healthz");
    expect(liveness.statusCode).toBe(200);
    expect(liveness.headers["cache-control"]).toBe("no-store");
    expect(liveness.json()).toEqual({ status: "ok" });

    for (const headers of [
      {},
      { authorization: "Bearer incorrect" },
      { authorization: "Bearer incorrect", origin: "https://elsewhere.test" },
    ]) {
      const denied = await api.inject({ method: "GET", url: "/%72eadyz", headers });
      expect(denied.statusCode).toBe(404);
      expect(denied.headers["cache-control"]).toBe("no-store");
      expect(denied.json()).toEqual({ status: "not_found" });
    }
    expect(endpoint.connectionCount()).toBe(0);
  } finally {
    await endpoint.close();
    await api.close();
  }
});

test("enforces ops:readiness and second-factor presence on /readyz and returns sanitized statuses", async () => {
  const customer = clerk("customer", 0);
  const otherStaff = clerk("otherstaff", 0);
  const missingFactor = clerk("missingfactor", -1);
  const permitted = clerk("permitted", 120);
  const env = await setupReadiness([customer, otherStaff, missingFactor, permitted]);
  await env.signIn(customer);
  const otherStaffUser = await env.signIn(otherStaff);
  const missingFactorUser = await env.signIn(missingFactor);
  const permittedUser = await env.signIn(permitted);
  await env.grant(otherStaffUser, "config:history");
  await env.grant(missingFactorUser, "ops:readiness");
  await env.grant(permittedUser, "ops:readiness");

  const headers = (token: string) => ({ authorization: `Bearer ${token}`, "x-request-id": "readiness-req" });
  const deniedResponses = [
    await env.api.inject({ method: "GET", url: "/readyz" }),
    await env.api.inject({ method: "GET", url: "/readyz", headers: headers(customer.workspaceToken) }),
    await env.api.inject({ method: "GET", url: "/%72eadyz", headers: headers(otherStaff.workspaceToken) }),
  ];
  for (const response of deniedResponses) {
    expect(response.statusCode).toBe(404);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.json()).toEqual({ status: "not_found" });
  }

  const unverified = await env.api.inject({
    method: "GET",
    url: "/readyz",
    headers: headers(missingFactor.workspaceToken),
  });
  expect(unverified.statusCode).toBe(403);
  expect(unverified.headers["cache-control"]).toBe("no-store");
  expect(unverified.json()).toMatchObject({ code: "REVERIFICATION_REQUIRED", requestId: "readiness-req" });
  expect(env.readinessCalls()).toBe(0);

  const ready = await env.api.inject({
    method: "GET",
    url: "/%72eadyz",
    headers: headers(permitted.workspaceToken),
  });
  expect(ready.statusCode).toBe(200);
  expect(ready.headers["cache-control"]).toBe("no-store");
  expect(ready.json()).toEqual({ status: "ready" });
  expect(env.readinessCalls()).toBe(1);

  env.setReadinessUnavailable(true);
  const unavailable = await env.api.inject({
    method: "GET",
    url: "/readyz",
    headers: headers(permitted.workspaceToken),
  });
  expect(unavailable.statusCode).toBe(503);
  expect(unavailable.headers["cache-control"]).toBe("no-store");
  expect(unavailable.json()).toEqual({ status: "unavailable" });
  expect(env.readinessCalls()).toBe(2);
}, 30_000);

test("drains accepted HTTP work before closing the database and refuses new connections", async () => {
  const staff = clerk("drainstaff", 0);
  const accepted = Promise.withResolvers<undefined>();
  const finish = Promise.withResolvers<undefined>();
  const draining = Promise.withResolvers<undefined>();
  const env = await setupReadiness([staff], (api) => {
    api.addHook("preClose", (done) => {
      draining.resolve(undefined);
      done();
    });
    api.addHook("preHandler", async (request) => {
      if (request.routeOptions.url !== "/readyz") return;
      accepted.resolve(undefined);
      await finish.promise;
    });
  });
  const staffUser = await env.signIn(staff);
  await env.grant(staffUser, "ops:readiness");
  const url = await env.api.listen({ host: "127.0.0.1", port: 0 });
  const request = requestProbe(`${url}/readyz`, {
    authorization: `Bearer ${staff.workspaceToken}`,
    connection: "keep-alive",
  });
  await accepted.promise;
  const closed = env.api.close();
  try {
    await draining.promise;
    expect([503, "ECONNREFUSED", "ECONNRESET"]).toContain(await requestDuringDrain(url));
  } finally {
    finish.resolve(undefined);
  }
  const response = await request;
  expect(response.status).toBe(200);
  expect(response.headers["connection"]).toBe("close");
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body).toBe('{"status":"ready"}');
  await closed;
  await expect(env.rawPool.query("SELECT 1")).rejects.toThrow(/closed/u);
}, 30_000);

test("keeps readiness unavailable when no staff authorization is configured", async () => {
  const api = createApi();
  try {
    const response = await api.inject({
      method: "GET",
      url: "/readyz",
      headers: { authorization: "Bearer token" },
    });
    expect(response.statusCode).toBe(404);
    expect(response.headers["cache-control"]).toBe("no-store");
  } finally {
    await api.close();
  }
});

test("reports the release identity on liveness and every other response without database work", async () => {
  const endpoint = await createStalledPostgres("startup");
  const database = createDatabase({
    ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
    appUrl: endpoint.url,
    connectTimeoutMs: 200,
  });
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  const api = createApi(undefined, {
    database,
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
    release,
  });
  try {
    const liveness = await api.inject("/healthz");
    expect(liveness.statusCode).toBe(200);
    expect(liveness.headers["x-release-identity"]).toBe(release);
    const missing = await api.inject("/internal/config/history");
    expect(missing.statusCode).toBe(404);
    expect(missing.headers["x-release-identity"]).toBe(release);
    expect((await api.inject("/readyz")).headers["x-release-identity"]).toBe(release);
    expect(endpoint.connectionCount()).toBe(0);
  } finally {
    await endpoint.close();
    await api.close();
  }
});

test("omits the release identity when the build has none", async () => {
  const api = createApi();
  try {
    expect((await api.inject("/healthz")).headers["x-release-identity"]).toBeUndefined();
  } finally {
    await api.close();
  }
});
