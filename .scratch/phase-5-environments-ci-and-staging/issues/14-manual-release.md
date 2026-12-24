# 14. Deploy a checked revision across staging

Status: ready-for-agent

**What to build** — An operator can manually release a passing stage revision and distinguish a mixed deployment from a healthy one.

**Blocked by** — [03 Protect readiness and drain the API](03-protect-readiness.md), [04 Serve public and guest routes independently](04-public-and-guest.md), [07 Sign in with Google and revoke tester access](07-google-and-removal.md), [09 Keep tenant objects private in R2](09-private-objects.md), [10 Verify a pull request without hosted secrets](10-pr-checks.md), [11 Select compatibility and nightly tests](11-scheduled-coverage.md), [13 Migrate Neon and initialize staging settings](13-migrate-staging.md)

[Phase 5 · Release and recovery](../spec.md#release-and-recovery) · [Decisions](../decisions.md)

- [ ] Obtain human review for workflow and infrastructure edits. Refuse unverified revisions, failed migrations and unintended automatic deployment. Record a compatible predecessor when available.
- [ ] Deploy Astro, the workspace and Fastify from the same SHA. Verify observed release identities, HTTPS, DNS, public bootstrap, cache behavior, route isolation, probe outcomes and absence of admin routes.
- [ ] Prove mixed revisions and failed smoke cannot qualify. Preserve sanitized results and stop promotion when no safe predecessor exists. Keep rollback rehearsal separate from first deployment.

## Comments
