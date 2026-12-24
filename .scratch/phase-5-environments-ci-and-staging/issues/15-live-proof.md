# 15. Verify live sessions and data isolation

Status: ready-for-agent

**What to build** — The release owner can demonstrate that real staging identities and data respect isolation.

**Blocked by** — [14 Deploy a checked revision across staging](14-manual-release.md)

[Phase 5 · Testing Decisions](../spec.md#testing-decisions) · [Decisions](../decisions.md)

- [ ] Exercise email codes and Google with approved testers, rejection of unapproved accounts, clean redirects and private API denials. Remove a tester and prove the old session fails.
- [ ] Verify synthetic tenants on Neon with application-role reads, writes, commit and rollback reuse. Verify actual R2 readback, signed-access denial, bucket separation and cleanup.
- [ ] Restart the deployed API with a valid durable copy and verify version identity without a database wake. Exercise invalid-copy recovery on isolated data and retain sanitized before and after evidence.

## Comments
