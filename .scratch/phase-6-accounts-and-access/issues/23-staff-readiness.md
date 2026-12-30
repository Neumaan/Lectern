# 23. Check readiness as verified staff

Status: done

**What to build** — A staff member with `ops:readiness` runs the database readiness check from the console, and no shared token remains.

**Blocked by** — [19 Require a recent second factor for staff actions](19-recent-second-factor.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Round 2](../decisions.md#round-2-decisions) Q17

- [x] Make `/readyz` accept a staff session with `ops:readiness` and a second factor. Keep the 404 before any database work for every other caller, and the sanitized ready and unavailable answers.
- [x] Remove `READINESS_TOKEN` from the API env, the secret sync and the staging fixtures. The release smoke still expects 404. Add a console action that calls readiness.
- [x] Update the idle-Neon runbook step in `docs/testing.md` to use the console. Test no credential, a customer session, staff without the permission and permitted staff.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/probes.test.ts` and the idle window steps in `docs/testing.md`.
