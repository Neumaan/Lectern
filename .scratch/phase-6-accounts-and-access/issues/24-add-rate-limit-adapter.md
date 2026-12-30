# 24. Add the rate-limit adapter

Status: done

**What to build** — `@acme/security` provides a sliding-window rate-limit control backed by Upstash and an approved offline fake.

**Blocked by** — None — can start immediately

[Phase 6 · Rate limiting](../spec.md#rate-limiting) · [Round 2](../decisions.md#round-2-decisions) Q31, Q32

- [x] Create `@acme/security` from `packages/example` with a rate-limit control that takes a limit key, a subject and an injected clock and returns allowed or refused with a retry time.
- [x] Call the Upstash REST API through `@acme/http` with one sliding-window script and no new dependency, with a deadline from `providers.json` and `parseProvidersEnv`. The token is a secret, and the provider budget must not exceed the API's HTTP budget.
- [x] Add the approved fake `tests/fakes/upstash-redis.ts` with an injected clock and an unavailable mode, and test the window edges and the unavailable behavior: the request proceeds and logs a typed `RATE_LIMIT_UNAVAILABLE` warning and a sanitized Sentry event.

## Comments

- 2026-12-28, branch `t3/p6-24-rate-limit-adapter`. `createRateLimiter` in `@acme/security` sends one `EVAL` of a sliding-window-log script per check through `safeFetch` (`POST`, one attempt, `parseProvidersEnv(env).upstash.deadlineMs`). `providers.json` gains `upstash` (500 ms default, 50 to 5,000, one attempt), and `UPSTASH_API_BASE_URL` is optional because each environment has its own database. `parseOutboundEnv(env, ["upstash"])` rejects a deadline above `HTTP_DEADLINE_MS`. The token is an option for the app's env module to pass. Verified offline with `pnpm exec vitest run packages/config packages/security tests/fakes/upstash-redis.test.ts`: the window edge one millisecond before and at the window end, the retry time, recovery, other subjects and limits, one `EVAL` per check, a stalled fake (`TIMEOUT`) and a failing fake (`UPSTREAM_ERROR`) that allow the request and log `RATE_LIMIT_UNAVAILABLE`, unreadable replies, and a recorded log line without the token or the client address.
- Not covered here: the Lua body runs only in the fake's model of it, so the Upstash live check must run it against a real database. No package has a Sentry hook, and the API's reporter takes only a request ID and status, so the adapter hands the sanitized event to an `onUnavailable` callback. The third item stays open until an app sends that event to Sentry, which ticket 25 can do when it creates the limiter. The Upstash response is checked by hand, because adding `zod` to the new package needs a lockfile change outside the workspace-link exception.
- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the entries above. `apps/api/src/rate-limit.test.ts` and `apps/api/src/sentry.test.ts` now cover the Sentry event. The check against real Upstash stays in ticket 31.
