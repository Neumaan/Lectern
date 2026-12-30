# 25. Limit session exchanges, API requests, account writes and staff commands

Status: done

**What to build** — Session exchanges, account writes and staff commands are refused past their configured limits.

**Blocked by** — [03 Read and update preferences through the private API](03-preferences-api.md), [09 Renew customer sessions up to the maximum age](09-renew-customer-sessions.md), [20 Serve configuration commands to verified staff](20-staff-config-commands.md), [24 Add the rate-limit adapter](24-add-rate-limit-adapter.md)

[Phase 6 · Rate limiting](../spec.md#rate-limiting) · [Round 2](../decisions.md#round-2-decisions) Q33 · [Round 3](../decisions.md#round-3-decisions) Q36

- [x] Add `policies.ts` to `@acme/config` with the [first workflow limits](../spec.md#rate-limiting) as runtime settings with bounds, and the matching config tests. The public settings projection never includes them.
- [x] Apply the limits to the session exchange and renewal by client address, and to signed-in API requests, account writes and staff commands by internal user. A refusal answers 429 with `Retry-After` and the generic error shape, and the workspace shows a retry state.
- [x] Test each limit with the fake and a fixed clock, and test that navigation checks and public settings reads are never limited.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/rate-limit.test.ts`, `apps/api/src/rate-limit-proxy.test.ts` and `packages/config/tests/lib/policies.test.ts`.
