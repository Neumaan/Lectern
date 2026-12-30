# Phase 15 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Set budgets for capacity and provider spend from staging measurements. Verify monitoring and escalation with named on-call and incident owners. Route each incident to its containment steps in the [security incident runbook](../../docs/testing.md#security-incident-response), and replace its single-owner rule.
2. Run restart and outage drills. Complete the security review and defensive moderation regressions.
3. Repeat the full paid flow on the launch candidate. Verify editing, publishing and downloads on iPhone Safari, Android Chrome and current desktop Chrome, Edge, Firefox and Safari. Review evidence from five guided first-deck sessions. [Launch rehearsal](../../docs/testing.md#public-launch-rehearsal)
4. Rehearse app rollback and database restore. Reconcile payments, credit holds, revoked links and deletions before resuming affected flows. Confirm required CI and Stryker evidence, and record release blockers for review. [Recovery rehearsal](../../docs/testing.md#recovery-rehearsal)
5. Select the status page provider, settle the incident procedures, verify the independent status page and show its link. Block public launch until it works, the approved terms, privacy and refund pages are live, and the homepage shows a [deck made in Lectern](../phase-8-public-website-and-onboarding/issues/27-real-sample-deck.md). [Phase 8 Q72–Q73, Q82, Q84, Q90](../phase-8-public-website-and-onboarding/decisions.md#round-5-decisions)

## Spec 28. Capacity, monitoring, and recovery

**Depends on.** Specs 10, 21, 22.

**Covers.** Define browser and backend budgets, provider quotas, capacity and spend limits, operational logs and alerts, on-call ownership, backups and incident recovery. Account for Neon idle behavior and the separate converter allocation. [Neon budget](../phase-3-database-and-storage/decisions.md#neon-free-compute-budget) · [Observability decision](../phase-5-environments-ci-and-staging/decisions.md#d-031--observability-email-and-llm-telemetry)

[Decisions and sources](decisions.md#spec-28-capacity-monitoring-and-recovery)

**Done when.** Staging exercises restart and outage recovery, confirms a usable restored database, and produces measurable baseline capacity and cost evidence.

**Open or to verify.** Set performance, memory, provider spend, recovery and alert thresholds from measured staging evidence.

## Spec 29. Launch acceptance and readiness

**Depends on.** Specs 3–15 for the paid staging journey in Phase 13. The Phase 15 release review also uses the quality, deployment, security, privacy, support, communications, policy, recovery and analytics evidence from specs 17, 21–25 and 27–30.

**Covers.** Own the integrated staging rehearsal, acceptance evidence, browser and export verification, operational rollback, backup restore and release decision. [Public launch rehearsal](../../docs/testing.md#public-launch-rehearsal)

[Decisions and sources](decisions.md#spec-29-launch-acceptance-and-readiness)

**Done when.** A new owner signs up, completes a provider-approved test payment, generates and edits a deck, exports in every approved format, and publishes a link a guest can view and comment on. Verify supported devices and recovery before opening signup.

**Open or to verify.** Record unresolved evidence and release blockers as they are found, including provider access and missing fidelity fixtures.
