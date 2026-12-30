# 28. Record the access review

Status: done

**What to build** — A reviewer reads one document that states the access rule of every route and procedure, and a test keeps it complete.

**Blocked by** — [08 Expire and end workspace sessions](08-expire-and-sign-out.md), [15 Sign out of all devices](15-sign-out-everywhere.md), [16 Disable and restore accounts from Clerk webhooks](16-sync-account-status.md), [22 Publish and roll back settings from the staff console](22-staff-console-publish.md), [23 Check readiness as verified staff](23-staff-readiness.md), [25 Limit session exchanges, API requests, account writes and staff commands](25-limit-api-requests.md)

[Phase 6 · Access review notes](../spec.md#access-review-notes) · [Round 1](../decisions.md#round-1-decisions) Q14

- [x] Write `docs/access-review.md` with one row per route and procedure on every host: path, method, caller, session, permission, tenant source, rate limit, cache policy and denial response.
- [x] Add a Vitest test in `apps/api` that fails when a registered route or contract procedure has no row, or a row names a route that does not exist.
- [x] List the database roles, staff permissions by role and provider accounts by name and scope, plus the upload, URL and moderation boundary rules and fixtures from the spec. Include no secret values or personal names.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `docs/access-review.md` and `apps/api/src/access-review.test.ts`.
