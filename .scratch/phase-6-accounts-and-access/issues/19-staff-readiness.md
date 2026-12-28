# 19. Check readiness as verified staff

Status: ready-for-agent

**What to build** — A staff member with `ops:readiness` runs the database readiness check from the console, and no shared token remains.

**Blocked by** — [17 Open the staff console with configuration history](17-staff-console-history.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Decisions](../decisions.md)

- [ ] Make `/readyz` accept a staff session with `ops:readiness` and a second factor. Keep the 404 before any database work for every other caller, and the sanitized ready and unavailable answers.
- [ ] Remove `READINESS_TOKEN` from the API env, the secret sync and the staging fixtures. Add a console action that calls readiness.
- [ ] Update the idle-Neon runbook step in `docs/testing.md` to use the console. Test no credential, a customer session, staff without the permission and permitted staff.

## Comments
