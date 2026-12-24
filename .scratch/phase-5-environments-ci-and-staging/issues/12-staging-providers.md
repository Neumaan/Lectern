# 12. Prepare isolated staging services

Status: ready-for-agent

**What to build** — The operator can target staging independently of local and future production resources.

**Blocked by** — [02 Rehearse provider recovery](02-operator-recovery.md)

[Phase 5 · Environment and operator access](../spec.md#environment-and-operator-access) · [Decisions](../decisions.md)

- [ ] Obtain the owner’s base domain and approved development access. Apply human-reviewed deployment definitions for four staging hosts, Virginia Render and Neon, two private R2 buckets and scoped secrets. Keep production empty.
- [ ] Verify Clerk development separation, tester restrictions and callback origins, Sentry staging access and Upstash account access. Check separate runtime and migration credentials and bucket permissions.
- [ ] Verify secret synchronization and rotation without exposing values. Record nonsecret readiness results and costs requiring approval. Do not authorize paid changes.

## Comments
