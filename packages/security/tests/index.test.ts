import { createLogger } from "@acme/logger";
import { afterEach, expect, test } from "vitest";
import { createUpstashRedisFake } from "../../../tests/fakes/upstash-redis.ts";
import { createRateLimiter, type RateLimit } from "../index.ts";

const token = "upstash-fixture-token";
const start = 1_767_225_600_000;
let now = start;
const fake = createUpstashRedisFake({ token, clock: () => now });
afterEach(() => fake.close());

const exchange: RateLimit = { key: "sessionExchange", limit: 2, windowMs: 60_000 };
const client = "203.0.113.7";

test("allows hits up to the limit, refuses at the window edge with the retry time, then allows again", async () => {
  const limiter = createRateLimiter({
    apiBaseUrl: await fake.start(),
    deadlineMs: 2_000,
    token,
    clock: () => now,
    logger: createLogger({ write: () => undefined }),
  });
  expect(await limiter.check(exchange, client)).toEqual({ allowed: true });
  now = start + 30_000;
  expect(await limiter.check(exchange, client)).toEqual({ allowed: true });
  now = start + 59_999;
  expect(await limiter.check(exchange, client)).toEqual({ allowed: false, retryAfterMs: 1 });
  expect(await limiter.check(exchange, "198.51.100.2")).toEqual({ allowed: true });
  expect(await limiter.check({ ...exchange, key: "accountWrites" }, client)).toEqual({ allowed: true });
  now = start + 60_000;
  expect(await limiter.check(exchange, client)).toEqual({ allowed: true });
  expect(await limiter.check(exchange, client)).toEqual({ allowed: false, retryAfterMs: 30_000 });
  expect(fake.commands.map(([name]) => name)).toEqual(Array.from({ length: 7 }, () => "EVAL"));
  const key = `rate-limit:sessionExchange:${client}`;
  expect(fake.commands[0]?.slice(2)).toEqual(["1", key, `${start}`, "60000", "2"]);
});
