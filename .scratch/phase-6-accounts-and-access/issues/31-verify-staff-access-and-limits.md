# 31. Verify staff access and rate limits on staging

Status: ready-for-human

**What to build** — The release owner shows that staff identity, the second factor and rate limits behave on staging as they do offline.

**Blocked by** — [22 Publish and roll back settings from the staff console](22-staff-console-publish.md), [23 Check readiness as verified staff](23-staff-readiness.md), [25 Limit session exchanges, API requests, account writes and staff commands](25-limit-api-requests.md)

[Phase 6 · Testing Decisions](../spec.md#testing-decisions) · [Round 2](../decisions.md#round-2-decisions) Q25, Q26 · [Round 3](../decisions.md#round-3-decisions)

- [ ] **Needs live accounts.** Grant a staging staff account with the CLI and enroll an authenticator on Clerk's hosted account pages. Confirm the second-factor claim names and ages that ticket 19 relies on, and record any difference as a defect.
- [ ] Publish and roll back a disposable settings change from the console with a recent second factor. Confirm that a stale factor asks to re-verify and that a customer session gets 404. Run readiness as permitted staff and confirm that Neon wakes.
- [ ] Verify the Upstash adapter against the real staging database: a refused request, a recovered window and the unavailable behavior from Q32. Confirm Upstash cost stays within the approved plan.
- [ ] Record dates and outcomes only.

## Comments
