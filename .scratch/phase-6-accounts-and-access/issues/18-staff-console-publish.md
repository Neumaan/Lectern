# 18. Publish and roll back settings from the staff console

Status: needs-info

**What to build** — Staff review, publish and roll back settings, and repair delivery, from the console, re-verifying their second factor when asked.

**Blocked by** — [17 Open the staff console with configuration history](17-staff-console-history.md)

**Waiting on** — [OQ-2 Staff second-factor method](../decisions.md#oq-2-staff-second-factor-method)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Decisions](../decisions.md)

- [ ] Add the review diff, publish with reason and idempotency key, rollback to a retained version with reason, and delivery repair. A concurrent publication requires reload, as Phase 4 specifies.
- [ ] On `REVERIFICATION_REQUIRED`, run the agreed re-verification and retry the action with the same idempotency key, so the action takes effect once.
- [ ] Add built-stack Playwright tests for a publish and a rollback that the public bootstrap reflects, a stale factor that re-verifies, and a permission that is missing.

## Comments
