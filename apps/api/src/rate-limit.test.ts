import { Writable } from "node:stream";
import { RATE_LIMITED_MESSAGE, serviceErrorPayloadSchema } from "@acme/api-contract";
import { createClerkWorkspaceAuth } from "@acme/auth";
import type { ConfigPermission } from "@acme/authz";
import { defaultProductSettings } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv } from "@acme/db";
import { tenantIdSchema, type UserId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import { createRateLimiter, RATE_LIMIT_UNAVAILABLE } from "@acme/security";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createLocalHttpServerHarness, readRequestBody } from "../../../tests/fakes/local-http-server.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createUpstashRedisFake } from "../../../tests/fakes/upstash-redis.ts";
import { runStaffCli } from "../../../tooling/db/staff-cli.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { clientAddressOf, isAccountWritePath, isPrivateRpcPath, retryAfterSeconds } from "./rate-limit.ts";
import { createSentryReporter } from "./sentry.ts";

const origin = "https://app.example.test";
const upstashToken = "test-upstash-token-canary";
const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-0000000000a1");
const staffEnv = { APP_PROFILE: "local", OPERATIONS_TENANT_ID: operationsTenantId };
const budgets = loadOutboundBudgets({});
const sessionLimits = budgets.workspaceSession;
const startMs = Date.parse("2026-12-28T12:00:00.000Z");

async function createRateLimitedHarness(deadlineMs = 500) {
  let nowMs = startMs;
  const clock = () => nowMs;
  const advance = (ms: number) => {
    nowMs += ms;
  };
  const upstash = createUpstashRedisFake({ token: upstashToken, clock });
  const upstashUrl = await upstash.start();
  onTestFinished(() => upstash.close());

  const sentryIngest = createLocalHttpServerHarness();
  const sentryEnvelopes: string[] = [];
  const sentryOrigin = await sentryIngest.start((req, res) => {
    void (async () => {
      sentryEnvelopes.push(await readRequestBody(req));
      res.end();
    })();
  });
  onTestFinished(() => sentryIngest.close());

  const logs: string[] = [];
  const destination = new Writable({
    write(chunk, _encoding, done) {
      logs.push(String(chunk));
      done();
    },
  });
  const logger = createLogger(destination);
  const sentry = createSentryReporter({
    endpoint: `${sentryOrigin}/api/2/envelope/`,
    publicKey: "a".repeat(32),
    deadlineMs: 1_000,
    release: "ab".repeat(20),
    warn: (message) => logs.push(message),
  });
  const rateLimiter = createRateLimiter({
    apiBaseUrl: upstashUrl,
    deadlineMs,
    token: upstashToken,
    clock,
    logger,
    onUnavailable: () => sentry.captureRateLimitUnavailable(),
  });

  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const startSeconds = Math.floor(startMs / 1_000);
  const first = clerkFixture(
    origin,
    "active",
    "rlFirst",
    "user_rl_first",
    { fva: [5, 0], iat: startSeconds },
    {
      createdAt: startSeconds,
      iat: startSeconds,
      exp: startSeconds + sessionLimits.lifetimeSeconds,
    },
  );
  const second = clerkFixture(
    origin,
    "active",
    "rlSecond",
    "user_rl_second",
    { fva: [5, 0], iat: startSeconds },
    {
      createdAt: startSeconds,
      iat: startSeconds,
      exp: startSeconds + sessionLimits.lifetimeSeconds,
    },
  );

  const now = () => new Date(nowMs);
  const api = createApi(logger, {
    database,
    workspaceOrigin: origin,
    rateLimiter,
    sentry,
    staffAuthorization: { operationsTenantId, ...budgets.staffAuthorization },
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth(
        { ...first.options, ...sessionLimits, now },
        clerkFixtureProvider(first, second),
        accounts,
      ),
  });
  onTestFinished(() => api.close());

  async function grantStaff(session: typeof first, ...permissions: ConfigPermission[]): Promise<UserId> {
    const exchange = await api.inject({
      method: "POST",
      url: "/private/session/exchange",
      remoteAddress: "198.51.100.99",
      headers: { authorization: `Bearer ${session.browserToken}` },
    });
    expect(exchange.statusCode).toBe(200);
    const account = await database.resolveAccount({ provider: "clerk", subject: session.subject });
    if (!account) throw new Error("Expected staff account");
    await pool.query("RESET ROLE");
    try {
      for (const permission of permissions) {
        await runStaffCli(["grant", account.userId, permission, "Rate limit test"], {
          env: staffEnv,
          now,
          openDatabase: () => ({ ...database, close: () => Promise.resolve() }),
          write: () => {},
        });
      }
    } finally {
      await pool.query("SET ROLE slides_app");
    }
    return account.userId;
  }

  return { api, database, upstash, first, second, logs, sentryEnvelopes, sentry, advance, grantStaff };
}

function assertRateLimited(
  response: { statusCode: number; headers: Record<string, unknown>; json: () => unknown },
  expectedRetryAfter: number | "positive",
  forbidden: readonly string[],
) {
  expect(response.statusCode).toBe(429);
  expect(response.headers["cache-control"]).toBe("no-store");
  const retryAfter = response.headers["retry-after"];
  expect(typeof retryAfter).toBe("string");
  expect(String(retryAfter)).toMatch(/^[1-9]\d*$/u);
  if (expectedRetryAfter === "positive") expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
  else expect(Number(retryAfter)).toBe(expectedRetryAfter);

  const payload = serviceErrorPayloadSchema.parse(response.json());
  expect(Object.keys(payload).sort()).toEqual(["code", "message", "requestId"]);
  expect(payload.code).toBe("RATE_LIMITED");
  expect(payload.message).toBe(RATE_LIMITED_MESSAGE);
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

test("helper functions classify paths, client addresses and Retry-After seconds", () => {
  expect(clientAddressOf({ ip: "203.0.113.7" })).toBe("203.0.113.7");
  expect(clientAddressOf({ ip: "" })).toBe("unknown");
  expect(isPrivateRpcPath("/private/rpc")).toBe(true);
  expect(isPrivateRpcPath("/private/rpc/account/preferences/get")).toBe(true);
  expect(isPrivateRpcPath("/private/session")).toBe(false);
  expect(isAccountWritePath("/private/rpc/account/preferences/update")).toBe(true);
  expect(isAccountWritePath("/private/rpc/account/profile/update")).toBe(true);
  expect(isAccountWritePath("/private/rpc/account/preferences/get")).toBe(false);
  expect(isAccountWritePath("/private/rpc/other/update")).toBe(false);
  expect(retryAfterSeconds(1)).toBe(1);
  expect(retryAfterSeconds(1_001)).toBe(2);
  expect(retryAfterSeconds(60_000)).toBe(60);
});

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
    for (const route of routes) {
      const response = await api.inject(route);
      expect([200, 204]).toContain(response.statusCode);
    }
  }
  expect(upstash.commands).toHaveLength(0);
}, 30_000);

test("enforces 10/min and 60/hour per client address across exchange and renewal without trusting forwarding headers", async () => {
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

  for (let i = 0; i < 10; i += 1) {
    expect((await exchange("203.0.113.10")).statusCode).toBe(200);
  }
  assertRateLimited(
    await exchange("203.0.113.10", {
      "x-forwarded-for": "198.51.100.99",
      "cf-connecting-ip": "198.51.100.99",
    }),
    60,
    ["203.0.113.10", "198.51.100.99", first.subject],
  );
  // A different socket address has its own window.
  expect((await exchange("203.0.113.11")).statusCode).toBe(200);

  // Minute 2..6: consume the remaining 50 hits of the 60/hour budget across exchange and renewal.
  for (let minute = 1; minute <= 5; minute += 1) {
    advance(60_000);
    for (let i = 0; i < 5; i += 1) expect((await exchange("203.0.113.10")).statusCode).toBe(200);
    for (let i = 0; i < 5; i += 1) expect((await renew("203.0.113.10")).statusCode).toBe(200);
  }

  // Minute 7: minute window is open, but hour window (60) is full.
  advance(60_000);
  assertRateLimited(await renew("203.0.113.10"), 3_240, ["203.0.113.10", first.subject]);

  // After the oldest hits age past 1 hour, requests succeed again.
  advance(54 * 60_000);
  expect((await renew("203.0.113.10")).statusCode).toBe(200);
}, 30_000);

test("enforces 120/min signed-in API requests and 30/min account writes per internal user", async () => {
  const { api, database, first, second, advance } = await createRateLimitedHarness();
  expect(
    (
      await api.inject({
        method: "POST",
        url: "/private/session/exchange",
        remoteAddress: "198.51.100.1",
        headers: { authorization: `Bearer ${first.browserToken}` },
      })
    ).statusCode,
  ).toBe(200);
  expect(
    (
      await api.inject({
        method: "POST",
        url: "/private/session/exchange",
        remoteAddress: "198.51.100.2",
        headers: { authorization: `Bearer ${second.browserToken}` },
      })
    ).statusCode,
  ).toBe(200);

  const firstAccount = await database.resolveAccount({ provider: "clerk", subject: first.subject });
  if (!firstAccount) throw new Error("Expected first account");
  const rpc = (token: string, name: "get" | "update", payload: object = {}) =>
    api.inject({
      method: "POST",
      url: `/private/rpc/account/preferences/${name}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { json: payload },
    });

  for (let i = 0; i < 30; i += 1) {
    expect((await rpc(first.workspaceToken, "update", { theme: "dark" })).statusCode).toBe(200);
  }
  assertRateLimited(await rpc(first.workspaceToken, "update", { theme: "light" }), 60, [
    firstAccount.userId,
    first.subject,
  ]);
  // Another user's writes remain open.
  expect((await rpc(second.workspaceToken, "update", { theme: "light" })).statusCode).toBe(200);

  // The refused 31st write did not consume the 90 remaining signed-in requests for `first`.
  for (let i = 0; i < 90; i += 1) {
    expect((await rpc(first.workspaceToken, "get")).statusCode).toBe(200);
  }
  assertRateLimited(await rpc(first.workspaceToken, "get"), 60, [firstAccount.userId, first.subject]);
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

    const response = await api.inject({
      method: "POST",
      url: "/private/session/exchange",
      remoteAddress: "203.0.113.55",
      headers: { authorization: `Bearer ${first.browserToken}` },
    });
    expect(response.statusCode).toBe(200);
    await sentry.close();

    const joinedLogs = logs.join("");
    expect(joinedLogs).toContain(RATE_LIMIT_UNAVAILABLE);
    expect(joinedLogs).not.toContain("203.0.113.55");
    expect(joinedLogs).not.toContain(upstashToken);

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

test("applies published runtime rate-limit changes dynamically on the next request", async () => {
  const { api, first, grantStaff } = await createRateLimitedHarness();
  const publisherUserId = await grantStaff(first, "config:history", "config:publish");
  const publish = await api.inject({
    method: "POST",
    url: "/internal/config/publish",
    headers: { authorization: `Bearer ${first.workspaceToken}` },
    payload: {
      expectedVersion: 0,
      idempotencyKey: "dyn-rate-limits",
      settings: {
        ...defaultProductSettings,
        rateLimits: {
          sessionExchangePerMinute: 2,
          sessionExchangePerHour: 10,
          signedInPerMinute: 3,
          accountWritesPerMinute: 1,
          staffCommandsPerMinute: 2,
        },
      },
    },
  });
  expect(publish.statusCode).toBe(200);

  // Staff limit is now 2/min (1 used by publish above).
  expect(
    (
      await api.inject({
        method: "GET",
        url: "/internal/config/history",
        headers: { authorization: `Bearer ${first.workspaceToken}` },
      })
    ).statusCode,
  ).toBe(200);
  assertRateLimited(
    await api.inject({
      method: "GET",
      url: "/internal/config/history",
      headers: { authorization: `Bearer ${first.workspaceToken}` },
    }),
    60,
    [publisherUserId],
  );

  // Session exchange limit is now 2/min per client address (grantStaff used a different IP).
  const exchange = () =>
    api.inject({
      method: "POST",
      url: "/private/session/exchange",
      remoteAddress: "203.0.113.200",
      headers: { authorization: `Bearer ${first.browserToken}` },
    });
  expect((await exchange()).statusCode).toBe(200);
  expect((await exchange()).statusCode).toBe(200);
  assertRateLimited(await exchange(), 60, ["203.0.113.200"]);

  // Account write limit is now 1/min, signed-in limit is now 3/min.
  const rpc = (name: "get" | "update", payload: object = {}) =>
    api.inject({
      method: "POST",
      url: `/private/rpc/account/preferences/${name}`,
      headers: { authorization: `Bearer ${first.workspaceToken}` },
      payload: { json: payload },
    });
  expect((await rpc("update", { theme: "dark" })).statusCode).toBe(200);
  assertRateLimited(await rpc("update", { theme: "light" }), 60, [first.subject]);
  expect((await rpc("get")).statusCode).toBe(200);
  expect((await rpc("get")).statusCode).toBe(200);
  assertRateLimited(await rpc("get"), 60, [first.subject]);
}, 30_000);
