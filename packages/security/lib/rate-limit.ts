import { safeFetch, type HttpError } from "@acme/http";
import type { createLogger } from "@acme/logger";
import { z } from "zod";

export const RATE_LIMIT_UNAVAILABLE = "RATE_LIMIT_UNAVAILABLE";

/** At most `limit` hits for one subject in any span of `windowMs`. `key` names the limit, such as a workflow. */
export type RateLimit = { readonly key: string; readonly limit: number; readonly windowMs: number };

export type RateLimitDecision = { allowed: true } | { allowed: false; retryAfterMs: number };

/** What a failed check reports. It never carries the subject, the token or the provider's reply. */
export type RateLimitUnavailable = {
  code: typeof RATE_LIMIT_UNAVAILABLE;
  limitKey: string;
  failure: HttpError["code"];
};

export type RateLimiterOptions = {
  /** From `parseProvidersEnv(env).upstash`. The token is a secret from the app's env module. */
  readonly apiBaseUrl: string;
  readonly deadlineMs: number;
  readonly token: string;
  readonly clock: () => number;
  readonly logger: Pick<ReturnType<typeof createLogger>, "warn">;
  /** Receives the sanitized event for error reporting, such as Sentry. */
  readonly onUnavailable?: (event: RateLimitUnavailable) => void;
};

// A sliding-window log in one sorted set per limit and subject: drop hits at or before `now - window`, then record
// this hit if there is room, or answer when the oldest hit leaves. A refused hit is not recorded.
// Probing ZSCORE avoids overwriting an existing member if the clock rolls back to a previously used millisecond.
const slidingWindowScript = `
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
local count = redis.call('ZCARD', KEYS[1])
if count < tonumber(ARGV[3]) then
  local seq = count
  local member = ARGV[1] .. ':' .. seq
  while redis.call('ZSCORE', KEYS[1], member) do
    seq = seq + 1
    member = ARGV[1] .. ':' .. seq
  end
  redis.call('ZADD', KEYS[1], ARGV[1], member)
  redis.call('PEXPIRE', KEYS[1], window)
  return {1, 0}
end
local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
return {0, tonumber(oldest[2]) + window - now}
`;

const isPositive = (value: unknown): value is number => Number.isSafeInteger(value) && Number(value) > 0;

const rateLimitResponse = z
  .strictObject({
    result: z.union([z.tuple([z.literal(1), z.literal(0)]), z.tuple([z.literal(0), z.int().positive()])]),
  })
  .transform(({ result: [allowed, retryAfterMs] }): RateLimitDecision =>
    allowed === 1 ? { allowed: true } : { allowed: false, retryAfterMs },
  );

function assertCountable(rule: RateLimit, now: number) {
  if (![rule.limit, rule.windowMs, now].every(isPositive)) {
    throw new RangeError(`Rate limit ${rule.key} needs a whole positive limit, window and clock.`);
  }
}

/** One script call per check. When Upstash fails or misses its deadline, it allows and reports the failure. */
export function createRateLimiter(options: RateLimiterOptions) {
  function unavailable(limitKey: string, failure: HttpError["code"]): RateLimitDecision {
    const event: RateLimitUnavailable = { code: RATE_LIMIT_UNAVAILABLE, limitKey, failure };
    options.logger.warn(event, "Rate limit unavailable; the request proceeds");
    options.onUnavailable?.(event);
    return { allowed: true };
  }
  return {
    async check(rule: RateLimit, subject: string): Promise<RateLimitDecision> {
      const now = options.clock();
      assertCountable(rule, now);
      const key = `rate-limit:${rule.key}:${subject}`;
      const result = await safeFetch(options.apiBaseUrl, {
        method: "POST",
        schema: rateLimitResponse,
        maxAttempts: 1,
        deadlineMs: options.deadlineMs,
        headers: { authorization: `Bearer ${options.token}` },
        json: ["EVAL", slidingWindowScript, "1", key, String(now), String(rule.windowMs), String(rule.limit)],
      });
      if (result.isErr()) return unavailable(rule.key, result.error.code);
      return result.value;
    },
  };
}
