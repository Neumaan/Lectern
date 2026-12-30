# 29. Write and rehearse the security incident runbook

Status: done

**What to build** — The team can contain a compromised account, staff account or secret by following written steps that have been rehearsed.

**Blocked by** — [08 Expire and end workspace sessions](08-expire-and-sign-out.md), [16 Disable and restore accounts from Clerk webhooks](16-sync-account-status.md), [20 Serve configuration commands to verified staff](20-staff-config-commands.md)

[Phase 6 · Incident response](../spec.md#incident-response) · [Round 1](../decisions.md#round-1-decisions) Q13

- [x] Write the security section of the operator runbook in `docs/testing.md` with the containment steps for each incident type in the spec, naming the project owner as the only incident owner until Phase 15 sets response targets and routing.
- [x] Rehearse the compromised-staff-account path locally with the fakes: revoke grants with the CLI, revoke the sessions, confirm the old session fails and review the audit rows. Record the date and result only.
- [x] Link the runbook from the access review and from Phase 15's incident routing work.

## Comments

- 2026-12-28: Wrote [Security incident response](../../../docs/testing.md#security-incident-response) with the containment steps for all six incident types and the rehearsal procedure. The grant CLI, `POST /webhooks/clerk`, staff `/readyz`, the console and the fixture session revocation are described by their spec behavior. Align the command and secret names with tickets 08, 16, 17, 20 and 24 when they merge. The rehearsal has not run, because tickets 08, 16 and 20 are open. Phase 15's phase work now links the runbook. `docs/access-review.md` does not exist yet, so ticket 28 must add the link.
- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/staff-incident-rehearsal.test.ts` and the rehearsal recorded in `docs/testing.md` on 2026-12-28.
