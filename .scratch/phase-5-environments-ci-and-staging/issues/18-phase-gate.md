# 18. Verify and record Phase 5 acceptance

Status: ready-for-agent

**What to build** — The release owner can decide whether one exact candidate completes the scaffold.

**Blocked by** — [15 Verify live sessions and data isolation](15-live-proof.md), [16 Prove idle Neon and observable failures](16-idle-and-monitoring.md), [17 Restore a compatible release and redeploy](17-rollback.md)

[Phase 5 · Completion evidence](../spec.md#completion-evidence) · [Decisions](../decisions.md)

- [ ] Run bounded k6 and passive ZAP on the approved isolated staging scope with synthetic data. Record limits, observations, cleanup and any unresolved findings.
- [ ] Reconcile clean setup, hosted checks, deployment identities, recovery outcome, live access, storage, idle compute and rollback evidence against the final SHA. Rerun affected checks after any revision change.
- [ ] Attach local full Stryker and diff coverage evidence for the revision and base. Record an incomplete result if any required evidence is absent. Update the roadmap only after the gate passes.

## Comments

The [Phase 5 acceptance runbook](../../../docs/testing.md#phase-5-acceptance) describes the k6 rehearsal, passive ZAP analysis and revision evidence checker. The acceptance boxes require live staging evidence for one final candidate.

The Phase 5 review found these open implementation items:

- [Tickets 10](10-pr-checks.md) and [11](11-scheduled-coverage.md) need hosted acceptance evidence. Binding coverage for the keep-awake Worker is still missing, and the OpenAPI comparison detects drift without classifying breaking changes.
- [Tickets 13](13-migrate-staging.md) and [14](14-manual-release.md) still need migration and deployment wired into the protected release workflow. The runner exists and the workflow currently gates and smokes the revision already deployed.
- [Ticket 15](15-live-proof.md) needs a non-destructive procedure for the synthetic-tenant Neon exercise. The local database harness resets its target.
- [Ticket 16](16-idle-and-monitoring.md) still needs the Sentry integration and its bounded failure path.
- [Ticket 17](17-rollback.md) still needs live provider adapters, an operator command and a reversible candidate-specific fault for the rehearsal.

[Ticket 02](02-operator-recovery.md) waived the provisioning block. The phase completion criteria still require passing recovery evidence.

Local rehearsal evidence (2026-12-28): k6 2.4.0 completed 32 loopback API requests and passed all 64 status and identity checks. ZAP 2.17.1 imported the captured API response and completed the passive plan. The built-stack Playwright suite passed all 38 tests. These runs did not contact hosted staging.

The account-free follow-up wired migration, deployment and recovery into the staging workflow. The CI jobs run the pinned OpenAPI compatibility tool and a Workerd binding test. The Neon tenant proof rolls back its synthetic writes, and the API sends sanitized Sentry envelopes with a bounded drain. Provider effects, hosted checks and final promotion evidence still need the live acceptance runs.
