# 13. Migrate Neon and initialize staging settings

Status: ready-for-agent

**What to build** — An operator can bring fresh staging online once and safely repeat the release preparation.

**Blocked by** — [08 Recover public settings across restarts](08-settings-delivery.md), [12 Prepare isolated staging services](12-staging-providers.md), [19 Deliver public settings through R2](19-settings-in-r2.md)

[Phase 5 · Release and recovery](../spec.md#release-and-recovery) · [Decisions](../decisions.md)

- [ ] Serialize migrations using the direct migration role. Record versions and verify parallel attempts cannot apply a migration twice. Prove failure stops deployment on a disposable target.
- [ ] Verify restricted pooled runtime access to isolated Neon and initialize a valid private settings projection explicitly. Repeat setup and prove a newer copy is preserved.
- [ ] Verify startup from the synced environment without a live Infisical dependency. Capture only sanitized role, migration and version outcomes.

## Comments

On 2026-12-25, ticket 19 merged at `0c1839c`. Its R2 settings copy sends `If-None-Match: *` and `If-Match` as unsigned headers on a presigned URL, and only the approved fake has checked those conditions. Against the real settings bucket, verify that a second create returns 412, that a replace with a stale ETag returns 412, and that neither one overwrites the copy. [Ticket 19](19-settings-in-r2.md)
