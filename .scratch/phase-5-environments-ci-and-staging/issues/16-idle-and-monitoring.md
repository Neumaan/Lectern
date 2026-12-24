# 16. Prove idle Neon and observable failures

Status: ready-for-agent

**What to build** — The owner can keep the API awake, see failures and verify compute use without periodic database traffic.

**Blocked by** — [14 Deploy a checked revision across staging](14-manual-release.md)

[Phase 5 · Testing Decisions](../spec.md#testing-decisions) · [Decisions](../decisions.md)

- [ ] Enable the bounded five-minute Cloudflare trigger only against process liveness. Check failure logging and the API-only usage budget.
- [ ] Reserve a quiet window after suspension. Capture at least 30 minutes of ping results with Neon compute evidence, then separately demonstrate authorized readiness wakes Neon. Repeat if another test disturbed the window.
- [ ] Verify a sanitized Sentry event correlates to request and revision. Simulate telemetry unavailability and prove bounded behavior. Record graceful shutdown evidence.

## Comments
