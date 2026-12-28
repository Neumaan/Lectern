# 15. Require a recent second factor for staff actions

Status: needs-info

**What to build** — Staff configuration and readiness actions refuse a session whose second factor is missing or older than the agreed window.

**Blocked by** — [13 Grant staff permissions to verified accounts](13-grant-staff-permissions.md), [14 Sign in with a second factor](14-second-factor-sign-in.md)

**Waiting on** — [OQ-2 Staff second-factor method](../decisions.md#oq-2-staff-second-factor-method), [OQ-3 Staff second-factor window](../decisions.md#oq-3-staff-second-factor-window)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Decisions](../decisions.md)

- [ ] Report the second factor's age in the principal, from the session claims and the token's issue time, measured with the injected clock. Extend `tests/fakes/clerk.ts` with the second-factor claims.
- [ ] Add the window as a bounded Deployment setting. Publish, rollback and delivery repair need a recent factor. History and readiness need a factor on the session.
- [ ] Test that a caller without the permission gets the same 404 as a missing route, and that a permitted staff member with a missing or stale factor gets `REVERIFICATION_REQUIRED`. Use fixed clocks on both sides of the window.

## Comments
