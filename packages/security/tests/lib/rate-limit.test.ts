import { createLogger } from "@acme/logger";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { createUpstashRedisFake } from "../../../../tests/fakes/upstash-redis.ts";
import { createRateLimiter, RATE_LIMIT_UNAVAILABLE, type RateLimitUnavailable } from "../../index.ts";

const token = "upstash-fixture-token";
const now = 1_767_225_600_000;
const fake = createUpstashRedisFake({ token, clock: () => now });
const replies = createLocalHttpServerHarness();
afterEach(() => Promise.all([fake.close(), replies.close()]));

const exchange = { key: "sessionExchange", limit: 2, windowMs: 60_000 };
const client = "203.0.113.7";

type Overrides = { token?: string; deadlineMs?: number; clock?: () => number };

function limiterAt(apiBaseUrl: string, options: Overrides = {}) {
  const lines: string[] = [];
  const events: RateLimitUnavailable[] = [];
  const limiter = createRateLimiter({
    apiBaseUrl,
    deadlineMs: options.deadlineMs ?? 2_000,
    token: options.token ?? token,
    clock: options.clock ?? (() => now),
    logger: createLogger({ write: (line) => lines.push(line) }),
    onUnavailable: (event) => events.push(event),
  });
  return { limiter, lines, events };
}

const unavailable = (failure: string) => ({ code: RATE_LIMIT_UNAVAILABLE, limitKey: "sessionExchange", failure });

test.each([
  { mode: "stalled", secret: token, failure: "TIMEOUT", deadlineMs: 100 },
  { mode: "failing", secret: token, failure: "UPSTREAM_ERROR", deadlineMs: 2_000 },
  { mode: "available", secret: "wrong-token", failure: "UPSTREAM_ERROR", deadlineMs: 2_000 },
] as const)(
  "allows the request and logs RATE_LIMIT_UNAVAILABLE for $failure while Upstash is $mode",
  async ({ mode, secret, failure, deadlineMs }) => {
    fake.setAvailability(mode);
    const { limiter, lines, events } = limiterAt(await fake.start(), { token: secret, deadlineMs });
    expect(await limiter.check(exchange, client)).toEqual({ allowed: true });
    expect(events).toEqual([unavailable(failure)]);
    expect(lines.map((line): unknown => JSON.parse(line))).toMatchObject([{ level: 40, ...unavailable(failure) }]);
    expect(lines.join("")).not.toContain(secret);
    expect(lines.join("")).not.toContain(client);
    expect(fake.commands).toEqual([]);
  },
);

test.each([
  '{"result":"OK"}',
  '{"result":[0,0]}',
  '{"result":[1]}',
  '{"result":[1,0,9]}',
  '{"result":[1,0],"error":"ERR"}',
  '{"error":"ERR"}',
  "not json",
])("treats the reply %s as unavailable rather than a decision", async (reply) => {
  const origin = await replies.start((_req, res) => res.writeHead(200).end(reply));
  const { limiter, events } = limiterAt(origin);
  expect(await limiter.check(exchange, client)).toEqual({ allowed: true });
  expect(events).toEqual([unavailable("INVALID_RESPONSE")]);
});

test.each([
  ["a zero limit", { ...exchange, limit: 0 }, now],
  ["a fractional window", { ...exchange, windowMs: 1.5 }, now],
  ["a fractional clock", exchange, now + 0.5],
])("rejects %s before calling Upstash", async (_label, rule, at) => {
  const { limiter } = limiterAt(await fake.start(), { clock: () => at });
  await expect(limiter.check(rule, client)).rejects.toThrow(
    new RangeError("Rate limit sessionExchange needs a whole positive limit, window and clock."),
  );
  expect(fake.commands).toEqual([]);
});

test("sends a sliding-window script that checks ZSCORE before ZADD to survive clock rollbacks", async () => {
  const { limiter } = limiterAt(await fake.start());
  expect(await limiter.check(exchange, client)).toEqual({ allowed: true });
  const script = fake.commands[0]?.[1] ?? "";
  expect(script).toContain("ZSCORE");
  expect(script.indexOf("ZSCORE")).toBeLessThan(script.indexOf("ZADD"));
});
