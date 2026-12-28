# 21. Limit session exchanges, account writes and staff commands

Status: needs-info

**What to build** — Session exchanges, account writes and staff commands are refused past their configured limits.

**Blocked by** — [03 Read and update preferences through the private API](03-preferences-api.md), [16 Serve configuration commands to verified staff](16-staff-config-commands.md), [20 Add the rate-limit adapter](20-add-rate-limit-adapter.md)

**Waiting on** — [OQ-15 Rate-limit values and channel](../decisions.md#oq-15-rate-limit-values-and-channel)

[Phase 6 · Rate limiting](../spec.md#rate-limiting) · [Decisions](../decisions.md)

- [ ] Add `policies.ts` to `@acme/config` with the agreed limits, bounds and channel, and the matching config tests.
- [ ] Apply the limits to the session exchange by client address and to account writes and staff commands by internal user. A refusal answers 429 with `Retry-After` and the generic error shape, and the workspace shows a retry state.
- [ ] Test each limit with the fake and a fixed clock, and test that navigation checks and public settings reads are never limited.

## Comments
