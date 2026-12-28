# 24. Add the rate-limit adapter

Status: ready-for-agent

**What to build** — `@acme/security` provides a sliding-window rate-limit control backed by Upstash and an approved offline fake.

**Blocked by** — None — can start immediately

[Phase 6 · Rate limiting](../spec.md#rate-limiting) · [Round 2](../decisions.md#round-2-decisions) Q31, Q32

- [ ] Create `@acme/security` from `packages/example` with a rate-limit control that takes a limit key, a subject and an injected clock and returns allowed or refused with a retry time.
- [ ] Call the Upstash REST API through `@acme/http` with one sliding-window script and no new dependency, with a deadline from `providers.json` and `parseProvidersEnv`. The token is a secret, and the provider budget must not exceed the API's HTTP budget.
- [ ] Add the approved fake `tests/fakes/upstash-redis.ts` with an injected clock and an unavailable mode, and test the window edges and the unavailable behavior: the request proceeds and logs a typed `RATE_LIMIT_UNAVAILABLE` warning and a sanitized Sentry event.

## Comments
