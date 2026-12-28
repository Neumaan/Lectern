# 24. Write and rehearse the security incident runbook

Status: needs-info

**What to build** — The team can contain a compromised account, staff account or secret by following written steps that have been rehearsed.

**Blocked by** — [08 Expire and end workspace sessions](08-expire-and-sign-out.md), [16 Serve configuration commands to verified staff](16-staff-config-commands.md)

**Waiting on** — [OQ-17 Incident owners, escalation and response targets](../decisions.md#oq-17-incident-owners-escalation-and-response-targets)

[Phase 6 · Incident response](../spec.md#incident-response) · [Decisions](../decisions.md)

- [ ] Write the security section of the operator runbook in `docs/testing.md` with the containment steps for each incident type in the spec, naming the agreed owners and targets.
- [ ] Rehearse the compromised-staff-account path locally with the fakes: revoke grants with the CLI, revoke the sessions, confirm the old session fails and review the audit rows. Record the date and result only.
- [ ] Link the runbook from the access review and from Phase 15's incident routing work.

## Comments
