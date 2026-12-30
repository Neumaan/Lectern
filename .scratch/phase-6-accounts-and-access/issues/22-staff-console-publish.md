# 22. Publish and roll back settings from the staff console

Status: done

**What to build** — Staff review, publish and roll back settings, and repair delivery, from the console, re-verifying their second factor when asked.

**Blocked by** — [21 Open the staff console with configuration history](21-staff-console-history.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Round 2](../decisions.md#round-2-decisions) Q26, Q27

- [x] Add the review diff, publish with reason and idempotency key, rollback to a retained version with reason, and delivery repair, which requires `config:repair`. A concurrent publication requires reload, as Phase 4 specifies.
- [x] On `REVERIFICATION_REQUIRED`, ask for the authenticator code and retry the action with the same idempotency key, so the action takes effect once.
- [x] Add built-stack Playwright tests for a publish and a rollback that the public bootstrap reflects, a stale factor that re-verifies, and a permission that is missing.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/web/src/staff-console-page.e2e.ts`, `apps/web/src/staff-reverify.e2e.ts` and `apps/web/src/staff-console-runner.test.ts`.
