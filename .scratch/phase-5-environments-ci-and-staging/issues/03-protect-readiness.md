# 03. Protect readiness and drain the API

Status: ready-for-agent

**What to build** — An operator can diagnose the database without letting periodic checks or unauthorized requests wake it.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Data and process behavior](../spec.md#data-and-process-behavior) · [Decisions](../decisions.md)

- [x] With the database unavailable, verify liveness still returns 200 and never invokes storage or identity providers.
- [x] Verify missing and incorrect operator headers return 404 before database access. Verify authorized readiness reports healthy and unavailable states with bounded timeouts, no-store and no secret leakage.
- [x] Send a request during shutdown. Prove accepted work drains, new work stops and the database pool closes.

## Comments

Set `READINESS_TOKEN` in the API's secret environment for each hosted deployment. Use a randomly generated base64url token of 32 to 256 characters and pass it in the HTTPS `Authorization: Bearer` header on manual `GET /readyz` requests. If the environment variable is absent, readiness returns 404. The authorized diagnostic returns 200 with `{"status":"ready"}` or 503 with `{"status":"unavailable"}`. Connection acquisition and query response each have a timeout. Continue scheduling only `/healthz`.

Local verification exercises Fastify with a stalled loopback database endpoint and a PGlite pool. Liveness and denied readiness requests open zero database connections. Existing tests also keep liveness at 200 with missing or corrupt settings storage. Hosted startup has no identity provider integration until [ticket 05](05-workspace-access.md). Authorized readiness reports success with PGlite and a sanitized 503 when the connection times out. A separate test proves a query timeout after connection. During shutdown, accepted HTTP work finishes, open event streams end, new work is rejected, and the pool closes. [Hosting verification](16-idle-and-monitoring.md) covers the staging rehearsal.
