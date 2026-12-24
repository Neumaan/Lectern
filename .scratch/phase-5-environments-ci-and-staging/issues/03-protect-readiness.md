# 03. Protect readiness and drain the API

Status: ready-for-agent

**What to build** — An operator can diagnose the database without letting periodic checks or unauthorized requests wake it.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Data and process behavior](../spec.md#data-and-process-behavior) · [Decisions](../decisions.md)

- [ ] With the database unavailable, verify liveness still returns 200 and never invokes storage or identity providers.
- [ ] Verify missing and incorrect operator headers return 404 before database access. Verify authorized readiness reports healthy and unavailable states with bounded timeouts, no-store and no secret leakage.
- [ ] Send a request during shutdown. Prove accepted work drains, new work stops and the database pool closes.

## Comments
