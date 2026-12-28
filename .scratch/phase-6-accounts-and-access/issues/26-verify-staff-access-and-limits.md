# 26. Verify staff access and rate limits on staging

Status: ready-for-human

**What to build** — The release owner shows that staff identity, the second factor and rate limits behave on staging as they do offline.

**Blocked by** — [18 Publish and roll back settings from the staff console](18-staff-console-publish.md), [19 Check readiness as verified staff](19-staff-readiness.md), [21 Limit session exchanges, account writes and staff commands](21-apply-rate-limits.md)

[Phase 6 · Testing Decisions](../spec.md#testing-decisions) · [Decisions](../decisions.md)

- [ ] **Needs live accounts.** Grant a staging staff account with the CLI. Confirm the second-factor claim names and ages that ticket 15 relies on, and record any difference as a defect.
- [ ] Publish and roll back a disposable settings change from the console with a recent second factor. Confirm that a stale factor asks to re-verify and that a customer session gets 404. Run readiness as permitted staff and confirm that Neon wakes.
- [ ] Verify the Upstash adapter against the real staging database: a refused request, a recovered window and the agreed unavailable behavior. Confirm Upstash cost stays within the approved plan.
- [ ] Record dates and outcomes only.

## Comments
