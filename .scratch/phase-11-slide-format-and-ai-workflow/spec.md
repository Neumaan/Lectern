# Phase 11 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Build spec 12a first. Define and validate restricted HTML and CSS, the configurable 1920 × 1080 stage, asset and font rules and structured chart data.
2. Build durable job and provider attempt state in Postgres and orchestrate work in-process with Mastra. Choose the applicable model and image adapters and capture confirmed usage and provider outcomes.
3. Use A2UI for clarification, an editable outline and template or brand conflict resolution. Keep clarification, source research and outline drafting within plan limits. Require approval of the estimate before slide writing and preserve planned slide IDs.
4. Use the Vercel AI SDK stream for actual stages and slide previews. Implement cancel, reconnect and restart recovery. Reuse the recorded configuration version and reconcile ambiguous attempts before retrying.
5. Mark each step as started before its provider call and report every job outcome to `@acme/billing`. Apply the approved [settlement rules](../phase-7-billing-and-credits/spec.md#estimates-holds-and-settlement) from Phase 7 and add applicable job notices through the transactional email boundary.
6. Before reserving credits, enforce AI availability during provider outages or after reaching a spend limit. Verify that in-flight jobs settle and that healthy deck features stay available under their access rules. [Job execution](decisions.md#consequences-1)

## Spec 10. AI workflow and job recovery

**Depends on.** Specs 6, 7, 8, 9, 18, 20.

**Covers.** Define A2UI clarification, editable outline and approval, provider selection, real job stages, previews, cancellation, reconnect and restart recovery. Preserve stable planned page IDs and the original configuration version on retry. Reconcile ambiguous model attempts before replay. [Jobs and progress](decisions.md#d-026--job-execution-rate-limits-and-progress) · [AI and media adapters](decisions.md#d-033--ai-and-media-adapters)

**Related sources.** [Panels, dialogs and route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states) · [Clarification and live progress · Q86–Q87](../../docs/archive/research/early-grilling.md#24-slides-creation-editing-and-export-fidelity) · [Generate approval and retry · Q90–Q91](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Live activity and internal model selection · Q139–Q140](../../docs/archive/research/early-grilling.md#confirmed-decisions) · [Configuration on retries · Q23](../../docs/archive/research/early-grilling.md#index-round-3-decisions) · [Provider outage and spending limits · Q10](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [D-022](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary) · [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering)

**Done when.** A paid owner approves a deck, sees real stage progress and can disconnect, cancel or resume eligible work while completed slides and credit state remain consistent.

**Open or to verify.** Choose the generated-image provider, finish provider and usage contracts, and verify restart behavior, job limits and reconciliation in staging.
