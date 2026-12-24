# 17. Restore a compatible release and redeploy

Status: ready-for-agent

**What to build** — The operator can recover all application surfaces after a candidate regression without losing data or settings.

**Blocked by** — [14 Deploy a checked revision across staging](14-manual-release.md)

[Phase 5 · Release and recovery](../spec.md#release-and-recovery) · [Decisions](../decisions.md)

- [ ] Establish two identifiable compatible staging releases. Exercise a controlled candidate failure and verify automatic rollback of both Workers surfaces and Render, followed by smoke.
- [ ] Compare applied migration versions and active settings versions before and after restoration. Neither may regress. Redeploy the intended candidate and verify matching identities.
- [ ] Prove an ambiguous failure, missing predecessor or failed restore stops promotion and retains sanitized evidence. Coordinate the rehearsal outside the idle-compute window.

## Comments
