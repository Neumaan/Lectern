import { RATE_LIMITED_MESSAGE, serviceErrorPayloadSchema } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import type { ConfigPermission } from "@acme/authz";
import { defaultProductSettings } from "@acme/config";
import { tenantIdSchema, type UserId } from "@acme/ids";
import { createRateLimiter, RATE_LIMIT_UNAVAILABLE } from "@acme/security";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createUpstashRedisFake } from "../../../tests/fakes/upstash-redis.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import {
  createLogCapture,
  createMigratedAppDatabase,
  createSentryCapture,
  exchangeBrowserSession,
  changeStaffViaCli,
  injectPrivateRpc,
  resolveFixtureUserId,
} from "./tests/helpers.ts";

const origin = "https://app.example.test";
const upstashToken = "test-upstash-token-canary";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const budgets = loadOutboundBudgets({});
const sessionLimits = budgets.workspaceSession;
const startMs = Date.parse("2026-12-28T12:00:00.000Z");

const fixtureSession = (name: string, subject: string, startSeconds: number) =>
  clerkFixture(
    origin,
    "active",
    name,
    subject,
    { fva: [5, 0], iat: startSeconds },
    { createdAt: startSeconds, iat: startSeconds, exp: startSeconds + sessionLimits.lifetimeSeconds },
  );

async function startObservedDependencies(clock: () => number, deadlineMs: number) {
  const upstash = createUpstashRedisFake({ token: upstashToken, clock });
  const upstashUrl = await upstash.start();
  onTestFinished(() => upstash.close());
  const { logs, logger } = createLogCapture();
  const { sentry, envelopes: sentryEnvelopes } = await createSentryCapture(logs);
  const rateLimiter = createRateLimiter({
    apiBaseUrl: upstashUrl,
    deadlineMs,
    token: upstashToken,
    clock,
    logger,
    onUnavailable: () => sentry.captureRateLimitUnavailable(),
  });
  return { upstash, logs, logger, sentry, sentryEnvelopes, rateLimiter };
}

// A check that misses its deadline is allowed and not counted, so counting tests get one a busy machine still meets.
async function createRateLimitedHarness(deadlineMs = 10_000) {
  let nowMs = startMs;
  const now = () => new Date(nowMs);
  const deps = await startObservedDependencies(() => nowMs, deadlineMs);
  const { pool, database } = await createMigratedAppDatabase();
  const startSeconds = Math.floor(startMs / 1_000);
  const first = fixtureSession("rlFirst", "user_rl_first", startSeconds);
  const second = fixtureSession("rlSecond", "user_rl_second", startSeconds);
  const api = createApi(deps.logger, {
    database,
    workspaceOrigin: origin,
    rateLimiter: deps.rateLimiter,
    sentry: deps.sentry,
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth(
        { ...first.options, ...sessionLimits, now },
        clerkFixtureProvider(first, second),
        accounts,
      ),
  });
  onTestFinished(() => api.close());
  const grantStaff = async (session: typeof first, ...permissions: ConfigPermission[]): Promise<UserId> => {
    await exchangeBrowserSession(api, session.browserToken, { remoteAddress: "198.51.100.99" });
    const userId = await resolveFixtureUserId(database, session.subject);
    await changeStaffViaCli({
      pool,
      database,
      operationsTenantId,
      userId,
      permissions,
      reason: "Rate limit test",
      now,
    });
    return userId;
  };
  return { api, database, ...deps, first, second, advance: (ms: number) => void (nowMs += ms), grantStaff };
}

function assertRateLimited(
  response: { statusCode: number; headers: Record<string, unknown>; json: () => unknown },
  expectedRetryAfter: number,
  forbidden: readonly string[],
) {
  expect([response.statusCode, response.headers["cache-control"]]).toEqual([429, "no-store"]);
  const retryAfter = String(response.headers["retry-after"]);
  expect(retryAfter).toMatch(/^[1-9]\d*$/u);
  expect(Number(retryAfter)).toBe(expectedRetryAfter);
  const payload = serviceErrorPayloadSchema.parse(response.json());
  expect(Object.keys(payload).sort()).toEqual(["code", "message", "requestId"]);
  expect([payload.code, payload.message]).toEqual(["RATE_LIMITED", RATE_LIMITED_MESSAGE]);
  const serialized = JSON.stringify({ code: payload.code, message: payload.message });
  for (const term of [
    ...forbidden,
    "sessionExchange",
    "signedIn",
    "accountWrites",
    "staffCommands",
    "10",
    "20",
    "30",
    "60",
    "120",
    upstashToken,
  ]) {
    expect(serialized).not.toContain(term);
  }
}

test("navigation checks, liveness and public settings reads are never limited", async () => {
  const { api, first, upstash } = await createRateLimitedHarness();
  const routes = [
    { method: "GET" as const, url: "/healthz" },
    { method: "GET" as const, url: "/rpc/workspace/bootstrap" },
    { method: "GET" as const, url: "/public/content" },
    { method: "GET" as const, url: "/public/branding" },
    { method: "GET" as const, url: "/public/features" },
    { method: "GET" as const, url: "/public/localization" },
    {
      method: "GET" as const,
      url: "/private/session",
      headers: { authorization: `Bearer ${first.workspaceToken}` },
    },
  ];
  for (let i = 0; i < 15; i += 1) {
    for (const route of routes) expect([200, 204]).toContain((await api.inject(route)).statusCode);
  }
  expect(upstash.commands).toHaveLength(0);
}, 30_000);

test("enforces 10/min and 60/hour per client address without trusting unconfigured forwarding headers", async () => {
  const { api, first, advance } = await createRateLimitedHarness();
  const exchange = (remoteAddress: string, extraHeaders: Record<string, string> = {}) =>
    api.inject({
      method: "POST",
      url: "/private/session/exchange",
      remoteAddress,
      headers: { authorization: `Bearer ${first.browserToken}`, ...extraHeaders },
    });
  const renew = (remoteAddress: string) =>
    api.inject({
      method: "POST",
      url: "/private/session/renew",
      remoteAddress,
      headers: { authorization: `Bearer ${first.workspaceToken}` },
    });
  for (let i = 0; i < 10; i += 1) expect((await exchange("203.0.113.10")).statusCode).toBe(200);
  assertRateLimited(
    await exchange("203.0.113.10", { "x-forwarded-for": "198.51.100.99", "cf-connecting-ip": "198.51.100.99" }),
    60,
    ["203.0.113.10", "198.51.100.99", first.subject],
  );
  expect((await exchange("203.0.113.11")).statusCode).toBe(200);
  for (let minute = 1; minute <= 5; minute += 1) {
    advance(60_000);
    for (let i = 0; i < 5; i += 1) expect((await exchange("203.0.113.10")).statusCode).toBe(200);
    for (let i = 0; i < 5; i += 1) expect((await renew("203.0.113.10")).statusCode).toBe(200);
  }
  advance(60_000);
  assertRateLimited(await renew("203.0.113.10"), 3_240, ["203.0.113.10", first.subject]);
  advance(54 * 60_000);
  expect((await renew("203.0.113.10")).statusCode).toBe(200);
}, 30_000);

test("enforces 120/min signed-in API requests and 30/min account writes per internal user", async () => {
  const { api, database, first, second, advance } = await createRateLimitedHarness();
  await exchangeBrowserSession(api, first.browserToken, { remoteAddress: "198.51.100.1" });
  await exchangeBrowserSession(api, second.browserToken, { remoteAddress: "198.51.100.2" });
  const firstUserId = await resolveFixtureUserId(database, first.subject);
  const rpc = (token: string, name: "get" | "update", input: object = {}) =>
    injectPrivateRpc(api, { url: `/private/rpc/account/preferences/${name}`, token, input });
  for (let i = 0; i < 30; i += 1)
    expect((await rpc(first.workspaceToken, "update", { theme: "dark" })).statusCode).toBe(200);
  assertRateLimited(await rpc(first.workspaceToken, "update", { theme: "light" }), 60, [
    firstUserId,
    first.subject,
  ]);
  expect((await rpc(second.workspaceToken, "update", { theme: "light" })).statusCode).toBe(200);
  for (let i = 0; i < 90; i += 1) expect((await rpc(first.workspaceToken, "get")).statusCode).toBe(200);
  assertRateLimited(await rpc(first.workspaceToken, "get"), 60, [firstUserId, first.subject]);
  expect((await rpc(second.workspaceToken, "get")).statusCode).toBe(200);
  advance(60_000);
  expect((await rpc(first.workspaceToken, "update", { theme: "system" })).statusCode).toBe(200);
}, 30_000);

test("enforces 20/min staff commands per internal user across config routes", async () => {
  const { api, first, second, advance, grantStaff } = await createRateLimitedHarness();
  const publisherUserId = await grantStaff(first, "config:history", "config:publish");
  await grantStaff(second, "config:history");
  const history = (token: string) =>
    api.inject({ method: "GET", url: "/internal/config/history", headers: { authorization: `Bearer ${token}` } });
  const review = (token: string) =>
    api.inject({
      method: "POST",
      url: "/internal/config/review",
      headers: { authorization: `Bearer ${token}` },
      payload: { settings: defaultProductSettings },
    });
  for (let i = 0; i < 10; i += 1) {
    expect((await history(first.workspaceToken)).statusCode).toBe(200);
    expect((await review(first.workspaceToken)).statusCode).toBe(200);
  }
  assertRateLimited(await history(first.workspaceToken), 60, [publisherUserId, operationsTenantId]);
  expect((await history(second.workspaceToken)).statusCode).toBe(200);
  advance(60_000);
  expect((await history(first.workspaceToken)).statusCode).toBe(200);
}, 30_000);

test.each(["failing", "stalled"] as const)(
  "fails open, logs RATE_LIMIT_UNAVAILABLE and reports to Sentry when Upstash is %s",
  async (mode) => {
    const { api, first, upstash, logs, sentryEnvelopes, sentry } = await createRateLimitedHarness(100);
    upstash.setAvailability(mode);
    expect(
      (await exchangeBrowserSession(api, first.browserToken, { remoteAddress: "203.0.113.55" })).statusCode,
    ).toBe(200);
    await sentry.close();
    expect(logs.join("")).toContain(RATE_LIMIT_UNAVAILABLE);
    expect(logs.join("")).not.toContain("203.0.113.55");
    expect(logs.join("")).not.toContain(upstashToken);
    expect(sentryEnvelopes.length).toBeGreaterThanOrEqual(1);
    for (const envelope of sentryEnvelopes) {
      expect(envelope).toContain(RATE_LIMIT_UNAVAILABLE);
      expect(envelope).not.toContain("203.0.113.55");
      expect(envelope).not.toContain(first.subject);
      expect(envelope).not.toContain(upstashToken);
    }
  },
  30_000,
);

test("counts readiness and staff-access checks against the signed-in limit", async () => {
  const { api, first, second, grantStaff } = await createRateLimitedHarness();
  const operatorId = await grantStaff(first, "ops:readiness");
  await grantStaff(second, "ops:readiness");
  const get = (url: string, token: string) =>
    api.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } });
  for (let i = 0; i < 60; i += 1) {
    expect((await get("/readyz", first.workspaceToken)).statusCode).toBe(200);
    expect((await get("/internal/staff/access", first.workspaceToken)).statusCode).toBe(204);
  }
  assertRateLimited(await get("/readyz", first.workspaceToken), 60, [operatorId, first.subject]);
  assertRateLimited(await get("/internal/staff/access", first.workspaceToken), 60, [operatorId, first.subject]);
  expect((await get("/readyz", second.workspaceToken)).statusCode).toBe(200);
}, 30_000);

const tightRateLimits = {
  ...defaultProductSettings,
  rateLimits: {
    sessionExchangePerMinute: 2,
    sessionExchangePerHour: 10,
    signedInPerMinute: 3,
    accountWritesPerMinute: 1,
    staffCommandsPerMinute: 2,
  },
};

test("applies published runtime rate-limit changes dynamically on the next request", async () => {
  const { api, first, grantStaff } = await createRateLimitedHarness();
  const publisherUserId = await grantStaff(first, "config:history", "config:publish");
  const payload = { expectedVersion: 0, idempotencyKey: "dyn-rate-limits", settings: tightRateLimits };
  const headers = { authorization: `Bearer ${first.workspaceToken}` };
  expect(
    (await api.inject({ method: "POST", url: "/internal/config/publish", headers, payload })).statusCode,
  ).toBe(200);
  const history = () => api.inject({ method: "GET", url: "/internal/config/history", headers });
  expect((await history()).statusCode).toBe(200);
  assertRateLimited(await history(), 60, [publisherUserId]);
  const exchange = () =>
    api.inject({
      method: "POST",
      url: "/private/session/exchange",
      remoteAddress: "203.0.113.200",
      headers: { authorization: `Bearer ${first.browserToken}` },
    });
  expect([(await exchange()).statusCode, (await exchange()).statusCode]).toEqual([200, 200]);
  assertRateLimited(await exchange(), 60, ["203.0.113.200"]);
  const rpc = (name: "get" | "update", input: object = {}) =>
    injectPrivateRpc(api, { url: `/private/rpc/account/preferences/${name}`, token: first.workspaceToken, input });
  expect((await rpc("update", { theme: "dark" })).statusCode).toBe(200);
  assertRateLimited(await rpc("update", { theme: "light" }), 60, [first.subject]);
  expect([(await rpc("get")).statusCode, (await rpc("get")).statusCode]).toEqual([200, 200]);
  assertRateLimited(await rpc("get"), 60, [first.subject]);
}, 30_000);
