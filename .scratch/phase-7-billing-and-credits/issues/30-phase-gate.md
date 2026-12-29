# 30. Verify and record Phase 7 acceptance

Status: ready-for-agent

**What to build** — The release owner can decide whether one exact candidate completes Phase 7.

**Blocked by** — [27 Record access rules and billing runbooks](27-access-review-and-runbooks.md), [28 Verify billing on staging with Dodo test mode](28-verify-billing-on-staging.md), [29 Get Dodo's approval for Lectern](29-get-dodo-approval.md)

[Phase 7 · Completion evidence](../spec.md#completion-evidence)

- [ ] Reconcile the local checks, Postgres 18 concurrency evidence, staging run and email proof against the final revision. Rerun what a later change affects.
- [ ] Attach full local Stryker and diff coverage for the revision and base. Record an incomplete result if required evidence is missing.
- [ ] Record Dodo's answer. A pending answer does not fail this gate, but the roadmap must show it as blocking live payments.
- [ ] Update the roadmap only after the gate passes.

## Comments
