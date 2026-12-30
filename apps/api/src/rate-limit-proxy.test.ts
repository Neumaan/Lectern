import { createClerkWorkspaceAuth } from "@acme/auth";
import { parseApiTrustProxyEnv } from "@acme/config";
import { createRateLimiter } from "@acme/security";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { createUpstashRedisFake } from "../../../tests/fakes/upstash-redis.ts";
import { loadApiStartup } from "./api-startup.ts";
import { createApi, type ApiOptions } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { clientAddressOf, retryAfterSeconds } from "./rate-limit.ts";
import { createLogCapture, createMigratedAppDatabase } from "./tests/helpers.ts";

const proxySecret = "synthetic-workspace-proxy-secret-0001";

test("counts a forwarded client address only beside the shared secret", () => {
  const forwarded = (secret: string, address = "203.0.113.20") => ({
    ip: "203.0.113.7",
    headers: { "x-workspace-proxy-secret": secret, "x-workspace-client-address": address },
  });
  expect(clientAddressOf(forwarded(proxySecret), proxySecret)).toBe("203.0.113.20");
  expect(clientAddressOf(forwarded(proxySecret, "2001:db8::7"), proxySecret)).toBe("2001:db8::7");
  expect(clientAddressOf(forwarded("another-secret"), proxySecret)).toBe("203.0.113.7");
  expect(clientAddressOf(forwarded(proxySecret), undefined)).toBe("203.0.113.7");
  expect(clientAddressOf(forwarded(proxySecret, "not-an-address"), proxySecret)).toBe("203.0.113.7");
  expect(clientAddressOf({ ip: "203.0.113.7", headers: {} }, proxySecret)).toBe("203.0.113.7");
  expect(clientAddressOf({ ip: "", headers: {} }, proxySecret)).toBe("unknown");
});

test("rounds Retry-After up to whole seconds", () => {
  expect([retryAfterSeconds(1), retryAfterSeconds(1_001), retryAfterSeconds(60_000)]).toEqual([1, 2, 60]);
});

const origin = "https://app.example.test";
const upstashToken = "test-upstash-token-proxy";
const sessionLimits = loadOutboundBudgets({}).workspaceSession;
const startMs = Date.parse("2026-12-28T12:00:00.000Z");

test("validates API_TRUST_PROXY and fails closed when unset or numeric", () => {
  expect(parseApiTrustProxyEnv({})).toBe(false);
  expect(parseApiTrustProxyEnv({ API_TRUST_PROXY: "false" })).toBe(false);
  expect(parseApiTrustProxyEnv({ API_TRUST_PROXY: "127.0.0.1" })).toBe("127.0.0.1");
  expect(parseApiTrustProxyEnv({ API_TRUST_PROXY: "10.0.0.0/8, fd00::/8" })).toEqual(["10.0.0.0/8", "fd00::/8"]);
  for (const entry of ["true", "1", "not-an-ip", "127.0.0.1/33", "fd00::/129"]) {
    expect(() => parseApiTrustProxyEnv({ API_TRUST_PROXY: entry })).toThrow("API_TRUST_PROXY");
  }
  expect(loadApiStartup({ APP_PROFILE: "local" }).options.trustProxy).toBe(false);
  expect(loadApiStartup({ APP_PROFILE: "local", API_TRUST_PROXY: "10.0.0.1" }).options.trustProxy).toBe(
    "10.0.0.1",
  );
});

async function createProxyTestApi(options: Pick<ApiOptions, "trustProxy" | "workspaceProxySecret">) {
  const clock = () => startMs;
  const upstash = createUpstashRedisFake({ token: upstashToken, clock });
  const upstashUrl = await upstash.start();
  onTestFinished(() => upstash.close());
  const { logger } = createLogCapture();
  const rateLimiter = createRateLimiter({
    apiBaseUrl: upstashUrl,
    // A check that misses its deadline is allowed and not counted, so a busy machine needs room here.
    deadlineMs: 10_000,
    token: upstashToken,
    clock,
    logger,
  });
  const { database } = await createMigratedAppDatabase();
  const startSeconds = Math.floor(startMs / 1_000);
  const fixture = clerkFixture(
    origin,
    "active",
    "proxyUser",
    "user_proxy_hop",
    { fva: [5, 0], iat: startSeconds },
    { createdAt: startSeconds, iat: startSeconds, exp: startSeconds + sessionLimits.lifetimeSeconds },
  );
  const api = createApi(logger, {
    database,
    workspaceOrigin: origin,
    ...options,
    rateLimiter,
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth(
        { ...fixture.options, ...sessionLimits, now: () => new Date(startMs) },
        fixture.provider,
        accounts,
      ),
  });
  onTestFinished(() => api.close());
  return { api, browserToken: fixture.browserToken };
}

test("trusted proxy CIDR separates clients while ignoring spoofed X-Forwarded-For entries and untrusted peers", async () => {
  const { api, browserToken } = await createProxyTestApi({ trustProxy: "10.0.0.1" });
  const exchange = (remoteAddress: string, forwardedFor: string) =>
    api.inject({
      method: "POST",
      url: "/private/session/exchange",
      remoteAddress,
      headers: { authorization: `Bearer ${browserToken}`, "x-forwarded-for": forwardedFor },
    });

  for (let i = 0; i < 10; i += 1) {
    expect((await exchange("10.0.0.1", "198.51.100.1")).statusCode).toBe(200);
  }
  // A spoofed leftmost entry added by the client still maps to the trusted proxy's immediate hop (198.51.100.1).
  expect((await exchange("10.0.0.1", "192.0.2.99, 198.51.100.1")).statusCode).toBe(429);
  // A distinct client behind the trusted proxy gets its own bucket.
  expect((await exchange("10.0.0.1", "198.51.100.2")).statusCode).toBe(200);
  // An untrusted direct peer cannot evade its bucket by spoofing X-Forwarded-For.
  for (let i = 0; i < 10; i += 1) {
    expect((await exchange("203.0.113.50", `198.51.100.${i + 10}`)).statusCode).toBe(200);
  }
  expect((await exchange("203.0.113.50", "198.51.100.99")).statusCode).toBe(429);
}, 30_000);

test("visitors behind the workspace server each get their own sign-in bucket", async () => {
  const { api, browserToken } = await createProxyTestApi({ workspaceProxySecret: proxySecret });
  // The workspace server connects from one address for every visitor.
  const exchange = (visitor: string, secret = proxySecret) =>
    api.inject({
      method: "POST",
      url: "/private/session/exchange",
      remoteAddress: "203.0.113.60",
      headers: {
        authorization: `Bearer ${browserToken}`,
        "x-workspace-client-address": visitor,
        "x-workspace-proxy-secret": secret,
      },
    });
  for (let i = 0; i < 10; i += 1) expect((await exchange("198.51.100.1")).statusCode).toBe(200);
  expect((await exchange("198.51.100.1")).statusCode).toBe(429);
  expect((await exchange("198.51.100.2")).statusCode).toBe(200);
  // A caller without the secret cannot choose its bucket.
  for (let i = 0; i < 10; i += 1) {
    expect((await exchange(`198.51.100.${i + 10}`, "guessed-secret")).statusCode).toBe(200);
  }
  expect((await exchange("198.51.100.99", "guessed-secret")).statusCode).toBe(429);
}, 30_000);
