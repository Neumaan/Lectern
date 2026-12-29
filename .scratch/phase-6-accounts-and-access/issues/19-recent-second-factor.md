# 19. Require a recent second factor for staff actions

Status: done

**What to build** — Staff configuration and readiness actions refuse a session whose second factor is missing or older than the configured window.

**Blocked by** — [17 Grant staff permissions to verified accounts](17-grant-staff-permissions.md), [18 Sign in with a second factor](18-second-factor-sign-in.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Round 2](../decisions.md#round-2-decisions) Q26 · [Round 3](../decisions.md#round-3-decisions) Q36

- [x] Report the second factor's age in the principal, from Clerk's factor-verification age claim (`fva`), measured with the injected clock. Extend `tests/fakes/clerk.ts` with the second-factor claims.
- [x] Add `staffSecondFactorMaxAgeSeconds` (900, bounded 300 to 3,600) as a Deployment setting. Publish, rollback and delivery repair need a recent factor. History and readiness need a factor on the session.
- [x] Test that a caller without the permission gets the same 404 as a missing route, and that a permitted staff member with a missing or stale factor gets `REVERIFICATION_REQUIRED`. Use fixed clocks on both sides of the window.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `packages/auth/tests/lib/clerk-factors.test.ts` and `apps/api/src/config-routes-matrix.test.ts`.
