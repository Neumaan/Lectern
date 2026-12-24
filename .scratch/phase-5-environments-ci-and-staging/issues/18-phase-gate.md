# 18. Verify and record Phase 5 acceptance

Status: ready-for-agent

**What to build** — The release owner can decide whether one exact candidate completes the scaffold.

**Blocked by** — [15 Verify live sessions and data isolation](15-live-proof.md), [16 Prove idle Neon and observable failures](16-idle-and-monitoring.md), [17 Restore a compatible release and redeploy](17-rollback.md)

[Phase 5 · Completion evidence](../spec.md#completion-evidence) · [Decisions](../decisions.md)

- [ ] Run bounded k6 and passive ZAP on the approved isolated staging scope with synthetic data. Record limits, observations, cleanup and any unresolved findings.
- [ ] Reconcile clean setup, hosted checks, deployment identities, recovery outcome, live access, storage, idle compute and rollback evidence against the final SHA. Rerun affected checks after any revision change.
- [ ] Attach local full Stryker and diff coverage evidence for the revision and base. Record an incomplete result if any required evidence is absent. Update the roadmap only after the gate passes.

## Comments
