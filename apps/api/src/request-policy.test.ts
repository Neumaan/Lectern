import type { FastifyInstance } from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { createClerkWorkspaceAuth } from "@acme/auth";
import {
  approvedClerkToken,
  clerkFixture,
  fixedClerkClock,
  frontendClerkToken,
} from "../../../tests/fakes/clerk.ts";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { exchangeBrowserSession } from "./tests/helpers.ts";

const workspaceOrigin = "https://app.example.test";
const sessionLimits = loadOutboundBudgets({}).workspaceSession;
const unauthorizedBody = { code: "UNAUTHORIZED", message: "Authentication required." };

const injectSession = (
  api: Pick<FastifyInstance, "inject">,
  method: "GET" | "POST",
  url: string,
  headers: Record<string, string>,
) => api.inject({ method, url, headers });

async function createClerkApi(clerk: ReturnType<typeof clerkFixture>) {
  const api = createApi(undefined, {
    workspaceOrigin,
    database: await createMigratedPgliteDatabase({ useRuntimeRole: true }),
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...clerk.options, ...sessionLimits, now: clerk.now }, clerk.provider, accounts),
  });
  onTestFinished(() => api.close());
  return api;
}

test("private preflight admits the configured workspace and rejects other origins", async () => {
  const api = createApi(undefined, { workspaceOrigin });
  onTestFinished(() => api.close());
  const allowed = await api.inject({
    method: "OPTIONS",
    url: "/private/session",
    headers: { origin: workspaceOrigin },
  });
  expect([
    allowed.statusCode,
    allowed.headers["access-control-allow-origin"],
    allowed.headers["access-control-allow-headers"],
    allowed.headers["cache-control"],
  ]).toEqual([204, workspaceOrigin, "authorization, content-type", "no-store"]);
  const denied = await api.inject({
    method: "OPTIONS",
    url: "/private/session",
    headers: { origin: `${workspaceOrigin}.example` },
  });
  expect([
    denied.statusCode,
    denied.headers["access-control-allow-origin"],
    denied.headers["cache-control"],
  ]).toEqual([403, undefined, "no-store"]);
});

test("the workspace server exchanges a fresh browser session for a workspace session", async () => {
  const clerk = clerkFixture(workspaceOrigin);
  const api = await createClerkApi(clerk);
  const granted = await exchangeBrowserSession(api, frontendClerkToken(workspaceOrigin));
  expect([granted.headers["cache-control"], granted.json()]).toEqual([
    "no-store",
    { token: approvedClerkToken, maxAgeSeconds: 604_800 },
  ]);
  const fromBrowser = await injectSession(api, "POST", "/private/session/exchange", {
    authorization: `Bearer ${frontendClerkToken(workspaceOrigin)}`,
    origin: workspaceOrigin,
  });
  const missing = await injectSession(api, "GET", "/private/missing", {
    authorization: `Bearer ${approvedClerkToken}`,
  });
  expect([fromBrowser.statusCode, fromBrowser.json()]).toEqual([404, missing.json()]);
  const reused = await injectSession(api, "POST", "/private/session/exchange", {
    authorization: `Bearer ${approvedClerkToken}`,
  });
  const signedOut = await injectSession(api, "POST", "/private/session/exchange", {
    authorization: "Bearer invalid",
  });
  expect([reused.statusCode, signedOut.statusCode, reused.json(), clerk.minted]).toEqual([
    401,
    401,
    unauthorizedBody,
    [28_800],
  ]);
}, 30_000);

test("revokes a live session server-to-server and rejects replay on session check and private RPC", async () => {
  const clerk = clerkFixture(workspaceOrigin);
  const api = await createClerkApi(clerk);
  await exchangeBrowserSession(api, clerk.browserToken);
  const authHeader = { authorization: `Bearer ${clerk.workspaceToken}` };
  const fromBrowser = await injectSession(api, "POST", "/private/session/revoke", {
    ...authHeader,
    origin: workspaceOrigin,
  });
  expect([fromBrowser.statusCode, clerk.revoked]).toEqual([404, []]);
  const revoked = await injectSession(api, "POST", "/private/session/revoke", authHeader);
  expect([revoked.statusCode, clerk.revoked]).toEqual([204, [clerk.sessionId]]);
  const checkAfter = await injectSession(api, "GET", "/private/session", authHeader);
  const rpcAfter = await api.inject({
    method: "POST",
    url: "/private/rpc/account/preferences/get",
    headers: authHeader,
    payload: {},
  });
  expect([checkAfter.statusCode, rpcAfter.statusCode, rpcAfter.json()]).toEqual([401, 401, unauthorizedBody]);
  const anonBrowser = await injectSession(api, "POST", "/private/session/revoke", {
    ...authHeader,
    origin: workspaceOrigin,
  });
  expect(anonBrowser.statusCode).toBe(401);
}, 30_000);

test("with a fixed clock past expiry, session check and private procedures answer 401 before any database query", async () => {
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
  database.withTenant = (tenantId, work) => ((tenantQueries += 1), originalWithTenant(tenantId, work));
  const api = createApi(undefined, {
    workspaceOrigin,
    database,
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...clerk.options, ...sessionLimits, now: clerk.now }, clerk.provider, {
        resolve: (identity) => ((accountQueries += 1), accounts.resolve(identity)),
        provision: (identity) => ((accountQueries += 1), accounts.provision(identity)),
      }),
  });
  onTestFinished(() => api.close());
  const authHeader = { authorization: `Bearer ${clerk.workspaceToken}` };
  const check = await injectSession(api, "GET", "/private/session", authHeader);
  const rpc = await api.inject({
    method: "POST",
    url: "/private/rpc/account/preferences/get",
    headers: authHeader,
    payload: {},
  });
  expect([check.statusCode, rpc.statusCode, rpc.json(), accountQueries, tenantQueries]).toEqual([
    401,
    401,
    unauthorizedBody,
    0,
    0,
  ]);
}, 30_000);
