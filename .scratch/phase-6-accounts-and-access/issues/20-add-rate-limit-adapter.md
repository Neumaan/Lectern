# 20. Add the rate-limit adapter

Status: needs-info

**What to build** — `@acme/security` provides a sliding-window rate-limit control backed by Upstash and an approved offline fake.

**Blocked by** — None — can start immediately

**Waiting on** — [OQ-13 Rate-limit implementation](../decisions.md#oq-13-rate-limit-implementation), [OQ-14 Rate-limit behavior when Upstash is unavailable](../decisions.md#oq-14-rate-limit-behavior-when-upstash-is-unavailable)

[Phase 6 · Rate limiting](../spec.md#rate-limiting) · [Decisions](../decisions.md)

- [ ] Create `@acme/security` from `packages/example` with a rate-limit control that takes a limit key, a subject and an injected clock and returns allowed or refused with a retry time.
- [ ] Implement the agreed Upstash access with a deadline from `providers.json` and `parseProvidersEnv`. The token is a secret, and the provider budget must not exceed the API's HTTP budget.
- [ ] Add the approved fake `tests/fakes/upstash-redis.ts` with an injected clock and an unavailable mode, and test the window edges and the agreed unavailable behavior.

## Comments
