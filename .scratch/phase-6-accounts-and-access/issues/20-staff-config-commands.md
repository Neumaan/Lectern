# 20. Serve configuration commands to verified staff

Status: done

**What to build** — Configuration commands run for verified staff in every environment, and the local operator harness is gone.

**Blocked by** — [19 Require a recent second factor for staff actions](19-recent-second-factor.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Round 2](../decisions.md#round-2-decisions) Q27, Q28

- [x] Mount `/internal/config/*` whenever a database is configured, resolving the actor from staff identity. Remove `LocalOperatorHarness`, its options and `OPERATOR_HARNESS`.
- [x] Update `tests/playwright/setup.ts` and the API tests to sign in a fake staff account and grant permissions with the ticket 17 CLI. Keep the existing replay, conflict and delivery tests passing.
- [x] Test history, review, publish, rollback and repair with each permission alone, with none and with a stale second factor. Every result matches the access rules of tickets 17 and 19.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/config-routes-matrix.test.ts` and `apps/api/src/config-routes.test.ts`. No reference to the operator harness is left in the code.
