import { createClerkWorkspaceAuth } from "@acme/auth";
import type { ConfigPermission } from "@acme/authz";
import { defaultProductSettings } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv, type DatabasePool } from "@acme/db";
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
import {
  changeFixtureStaffGrants,
  exchangeBrowserSession,
  resolveFixtureUserId,
  staffClerkFixture,
} from "./tests/helpers.ts";

const origin = "https://app.example.test";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const issuedAt = Date.parse("2026-12-28T10:00:00Z");
const budgets = loadOutboundBudgets({});
const clerk = (name: string, secondFactorMinutes: number) =>
  staffClerkFixture(origin, issuedAt, name, secondFactorMinutes);

function requestProbe(url: string, headers?: Record<string, string>) {
  return new Promise<{ status: number | undefined; headers: IncomingHttpHeaders; body: string }>(
    (resolve, reject) => {
      get(url, { agent: false, headers, signal: AbortSignal.timeout(10_000) }, (response) => {
        const chunks: string[] = [];
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => chunks.push(chunk)).on("error", reject);
        response.on("end", () =>
          resolve({ status: response.statusCode, headers: response.headers, body: chunks.join("") }),
        );
      }).on("error", reject);
    },
  );
}

async function requestDuringDrain(url: string) {
  try {
    return (await requestProbe(`${url}/healthz`)).status;
  } catch (error) {
    return error instanceof Error && "code" in error ? error.code : Promise.reject(error);
  }
}

function createObservedPool(rawPool: DatabasePool) {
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
  return {
    pool,
    readinessCalls: () => readinessCalls,
    setReadinessUnavailable: (v: boolean) => void (failReadiness = v),
  };
}

function createReadinessGrant(
  rawPool: DatabasePool,
  database: ReturnType<typeof createDatabase>,
  now: () => Date,
) {
  return (userId: UserId, ...permissions: ConfigPermission[]) =>
    changeFixtureStaffGrants({
      pool: rawPool,
      database,
      operationsTenantId,
      userId,
      action: "grant",
      permissions,
      reason: "Readiness check test",
      now: now(),
    });
}

async function setupReadiness(
  sessions: ReturnType<typeof clerk>[],
  configure?: (api: ReturnType<typeof createApi>) => void,
) {
  const rawPool = await createMigratedPglitePool({ useRuntimeRole: true });
  const observed = createObservedPool(rawPool);
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), observed.pool);
  const publicCopy = createMemoryPublicSettingsStore(defaultProductSettings);
  const now = () => new Date(issuedAt);
  const auth = createClerkWorkspaceAuth(
    { ...clerkFixture(origin).options, ...budgets.workspaceSession, now },
    clerkFixtureProvider(...sessions),
    createAccountDirectory(database, publicCopy, now),
  );
  const api = createApi(undefined, {
    database,
    workspaceOrigin: origin,
    workspaceAuth: () => auth,
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
  });
  configure?.(api);
  onTestFinished(() => api.close());
  return {
    api,
    rawPool,
    ...observed,
    grant: createReadinessGrant(rawPool, database, now),
    signIn: async (s: ReturnType<typeof clerk>) => (
      await exchangeBrowserSession(api, s.browserToken),
      resolveFixtureUserId(database, s.subject)
    ),
  };
}

async function createStalledProbeApi() {
  const endpoint = await createStalledPostgres("startup");
  const appUrl = endpoint.url;
  const database = createDatabase({
    ...parseAppDatabaseEnv({ APP_PROFILE: "local" }),
    appUrl,
    connectTimeoutMs: 200,
  });
  const auth = createClerkWorkspaceAuth(
    { ...clerkFixture(origin).options, ...budgets.workspaceSession, now: () => new Date(issuedAt) },
    clerkFixtureProvider(),
    createAccountDirectory(database, createMemoryPublicSettingsStore(defaultProductSettings)),
  );
  const staffAuthorization = { operationsTenantId, ...budgets.staffAuthorization };
  const api = createApi(undefined, {
    database,
    workspaceOrigin: origin,
    workspaceAuth: () => auth,
    staffAuthorization,
  });
  onTestFinished(async () => {
    await Promise.all([endpoint.close(), api.close()]);
  });
  return { api, endpoint };
}

test("liveness and unauthenticated readiness requests leave the database untouched and apply CORS", async () => {
  const { api, endpoint } = await createStalledProbeApi();
  const liveness = await api.inject("/healthz");
  expect([liveness.statusCode, liveness.headers["cache-control"], liveness.json()]).toEqual([
    200,
    "no-store",
    { status: "ok" },
  ]);
  for (const headers of [
    {},
    { authorization: "Bearer incorrect" },
    { authorization: "Bearer incorrect", origin },
  ]) {
    const denied = await api.inject({ method: "GET", url: "/%72eadyz", headers });
    expect([denied.statusCode, denied.headers["cache-control"], denied.json()]).toEqual([
      404,
      "no-store",
      { status: "not_found" },
    ]);
  }
  const foreign = await api.inject({
    method: "GET",
    url: "/%72eadyz",
    headers: { authorization: "Bearer incorrect", origin: "https://elsewhere.test" },
  });
  expect([
    foreign.statusCode,
    foreign.headers["cache-control"],
    foreign.headers["access-control-allow-origin"],
  ]).toEqual([403, "no-store", undefined]);
  expect(endpoint.connectionCount()).toBe(0);
});

async function seedReadinessUsers() {
  const customer = clerk("customer", 0);
  const otherStaff = clerk("otherstaff", 0);
  const missingFactor = clerk("missingfactor", -1);
  const permitted = clerk("permitted", 120);
  const env = await setupReadiness([customer, otherStaff, missingFactor, permitted]);
  await env.signIn(customer);
  await env.grant(await env.signIn(otherStaff), "config:history");
  await env.grant(await env.signIn(missingFactor), "ops:readiness");
  await env.grant(await env.signIn(permitted), "ops:readiness");
  return { env, customer, otherStaff, missingFactor, permitted };
}

async function expectDeniedReadiness(
  api: ReturnType<typeof createApi>,
  url: string,
  headers?: Record<string, string>,
) {
  const res = await api.inject({ method: "GET", url, ...(headers ? { headers } : {}) });
  expect([res.statusCode, res.headers["cache-control"], res.json()]).toEqual([
    404,
    "no-store",
    { status: "not_found" },
  ]);
}

test("enforces ops:readiness and second-factor presence on /readyz and returns sanitized statuses", async () => {
  const { env, customer, otherStaff, missingFactor, permitted } = await seedReadinessUsers();
  const h = (token: string) => ({ authorization: `Bearer ${token}`, "x-request-id": "readiness-req" });
  await expectDeniedReadiness(env.api, "/readyz");
  await expectDeniedReadiness(env.api, "/readyz", h(customer.workspaceToken));
  await expectDeniedReadiness(env.api, "/%72eadyz", h(otherStaff.workspaceToken));
  const unverified = await env.api.inject({
    method: "GET",
    url: "/readyz",
    headers: h(missingFactor.workspaceToken),
  });
  expect([unverified.statusCode, unverified.headers["cache-control"], env.readinessCalls()]).toEqual([
    403,
    "no-store",
    0,
  ]);
  expect(unverified.json()).toMatchObject({ code: "REVERIFICATION_REQUIRED", requestId: "readiness-req" });
  const ready = await env.api.inject({ method: "GET", url: "/%72eadyz", headers: h(permitted.workspaceToken) });
  expect([ready.statusCode, ready.headers["cache-control"], ready.json(), env.readinessCalls()]).toEqual([
    200,
    "no-store",
    { status: "ready" },
    1,
  ]);
  env.setReadinessUnavailable(true);
  const down = await env.api.inject({ method: "GET", url: "/readyz", headers: h(permitted.workspaceToken) });
  expect([down.statusCode, down.headers["cache-control"], down.json(), env.readinessCalls()]).toEqual([
    503,
    "no-store",
    { status: "unavailable" },
    2,
  ]);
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
  await env.grant(await env.signIn(staff), "ops:readiness");
  const url = await env.api.listen({ host: "127.0.0.1", port: 0 });
  const req = requestProbe(`${url}/readyz`, {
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
  const response = await req;
  expect([
    response.status,
    response.headers["connection"],
    response.headers["cache-control"],
    response.body,
  ]).toEqual([200, "close", "no-store", '{"status":"ready"}']);
  await closed;
  await expect(env.rawPool.query("SELECT 1")).rejects.toThrow(/closed/u);
}, 30_000);

test("keeps readiness unavailable without staff auth", async () => {
  const api = createApi();
  onTestFinished(() => api.close());
  const res = await api.inject({ method: "GET", url: "/readyz", headers: { authorization: "Bearer token" } });
  expect([res.statusCode, res.headers["cache-control"]]).toEqual([404, "no-store"]);
});
