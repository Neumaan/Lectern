# 23. Record the access review

Status: ready-for-agent

**What to build** — A reviewer reads one document that states the access rule of every route and procedure, and a test keeps it complete.

**Blocked by** — [08 Expire and end workspace sessions](08-expire-and-sign-out.md), [18 Publish and roll back settings from the staff console](18-staff-console-publish.md), [19 Check readiness as verified staff](19-staff-readiness.md), [21 Limit session exchanges, account writes and staff commands](21-apply-rate-limits.md)

[Phase 6 · Access review notes](../spec.md#access-review-notes) · [Decisions](../decisions.md)

- [ ] Write `docs/access-review.md` with one row per route and procedure on every host: path, method, caller, session, permission, tenant source, rate limit, cache policy and denial response.
- [ ] Add a Vitest test in `apps/api` that fails when a registered route or contract procedure has no row, or a row names a route that does not exist.
- [ ] List the database roles, staff permissions by role and provider accounts by name and scope, plus the upload, URL and moderation boundary rules and fixtures from the spec. Include no secret values or personal names.

## Comments
