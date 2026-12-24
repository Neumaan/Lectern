# Phase 14 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Verify supported account data export and deletion, publication and backup retention and cleanup after the final source reference.
2. Verify the staffed inbox, guest reports, audited billing corrections and staff suspension and restoration. Confirm that owners cannot restore staff-disabled guest access.
3. Publish approved terms, privacy, acceptable use, content rights, refunds and cancellation disclosures. Match signup and checkout to the final commercial catalog and policy decisions.
4. Verify hosted analytics inputs for checkout completion, time to first export or share, generation failures and cost per completed deck including failed attempts. Confirm consent and limit guest analytics to opt-in aggregates.

## Spec 23. Data privacy, retention, and account requests

**Depends on.** Specs 4, 19, 22.

**Covers.** Define customer data export and deletion through support, private referenced originals, 24-hour deletion of temporary processing copies, retention for published snapshots and backups, and telemetry privacy. [Source retention](../phase-10-sources-themes-and-brand-kits/spec.md#source-retention) · [Observability decision](../phase-5-environments-ci-and-staging/decisions.md#d-031--observability-email-and-llm-telemetry)

**Related sources.** [Account and billing](../phase-8-public-website-and-onboarding/spec.md#account-and-billing) · [Account data requests · Q73](../../docs/archive/research/early-grilling.md#21-saas-launch-checklist-questions) · [Original and temporary storage · Q36](../../docs/archive/research/early-grilling.md#index-round-5-decisions) · [Private source material · Q14](../../docs/archive/research/early-grilling.md#index-round-2-decisions) · [Storage lifecycle](../phase-3-database-and-storage/spec.md#object-storage-lifecycle) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [D-035](decisions.md#d-035--share-and-view-analytics-implementation)

**Done when.** A test data request can be traced through verification, delivery or deletion. Cleanup removes expired temporary copies while preserving referenced private originals.

**Open or to verify.** Decide retention after the last deck reference, backup expiry and the timing and format of customer data requests.

## Spec 24. Support, moderation, and billing corrections

**Depends on.** Specs 5, 6, 14, 22.

**Covers.** Define the staffed support inbox, help content, guest report intake, audited billing corrections and limited job visibility. Allow authorized staff to suspend and restore guest access under the agreed ownership rule. [Launch support](../../docs/product.md#launch-support-and-metrics) · [Report controls](../phase-6-accounts-and-access/spec.md#shared-artifact-reports)

**Related sources.** [Internal admin and support](../phase-8-public-website-and-onboarding/spec.md#internal-admin-and-support) · [Guest sharing](../phase-8-public-website-and-onboarding/spec.md#guest-sharing) · [Support and help · Q73](../../docs/archive/research/early-grilling.md#21-saas-launch-checklist-questions) · [Reports and staff disablement · Q8](../../docs/archive/research/early-grilling.md#index-round-1-decisions) · [Staff restoration · Q21](../../docs/archive/research/early-grilling.md#index-round-3-decisions) · [Refund handling · Q149](../../docs/archive/research/early-grilling.md#confirmed-decisions) · [Audited reversal · Q8](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics) · [D-024](../phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) · [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering)

**Done when.** A guest report reaches staff, a staff action records an audit trail, an owner cannot restore staff-disabled access, and billing corrections preserve ledger history.

**Open or to verify.** Assign support owners, response targets, routing and approved correction procedures.

## Spec 27. Customer policies and launch review

**Depends on.** Spec 2 for review in Phase 0. Specs 23 and 26 inform the approved policies in Phase 14.

**Covers.** Own public terms, privacy, acceptable use, content rights, refund and cancellation disclosures and the launch review process. Route product-specific disclosures into signup and checkout. [Launch support](../../docs/product.md#launch-support-and-metrics) · [Refund and cancellation rules](../phase-7-billing-and-credits/decisions.md#consequences)

**Related sources.** [Public website and help](../phase-8-public-website-and-onboarding/spec.md#public-website-and-help) · [Access and checkout](../phase-8-public-website-and-onboarding/spec.md#access-and-checkout) · [Customer support and data requests · Q73](../../docs/archive/research/early-grilling.md#21-saas-launch-checklist-questions) · [Policy ownership](../phase-0-scope-and-readiness/decisions.md#28-phase-0-scope-and-billing-sign-off) · [Public refund policy · Q149](../../docs/archive/research/early-grilling.md#confirmed-decisions) · [Renewal disclosures · Q7](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering)

**Done when.** Approved policies are accessible at the appropriate public and customer entry points and match the actual checkout, support and data workflows.

**Open or to verify.** Assign policy and legal review owners, and confirm jurisdiction and launch-market requirements with spec 26.

## Spec 30. Launch analytics

**Depends on.** Specs 5, 10, 13, 14.

**Covers.** Define checkout completion, time to first export or share, generation failure rate and cost per completed deck including failed attempts. Define aggregation, cohort and privacy rules with hosted PostHog. Coordinate opt-in aggregate guest view counts with sharing. [Launch metrics](../../docs/product.md#launch-support-and-metrics) · [Share analytics](../phase-13-exports-publishing-and-comments/spec.md#analytics)

**Related sources.** [First-month operational metrics · Q74](../../docs/archive/research/early-grilling.md#21-saas-launch-checklist-questions) · [Aggregate guest analytics · Q143](../../docs/archive/research/early-grilling.md#confirmed-decisions) · [Per-artifact analytics · Q68](../../docs/archive/research/early-grilling.md#20-shared-configuration-review) · [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics) · [D-031](../phase-5-environments-ci-and-staging/decisions.md#d-031--observability-email-and-llm-telemetry) · [D-035](decisions.md#d-035--share-and-view-analytics-implementation)

**Done when.** Test checkout, generation and export or publication produce traceable metric inputs once. The cost calculation includes failed attempts and guest analytics expose only the approved aggregate.

**Open or to verify.** Define event names, attribution and windows. Confirm consent and retention rules before enabling production collection.

## Analytics and instrumentation

Spec 30 owns definitions and reporting. These are required metrics and their source signals. Exact event names and payloads belong to the analytics contract.

| Metric or signal | Source |
|---|---|
| Checkout completion | Checkout start and verified payment outcome from specs 3 and 5. |
| Time to first export or share | First generation request in spec 10 to first successful export or publication in specs 13 and 14. Spec 30 defines aggregation. |
| Generation failure rate | Terminal generation results and attempts from spec 10. |
| Cost per completed deck | Confirmed provider cost and failed attempts from specs 6 and 10, separate from the customer's charged credits. |
| Opt-in guest views | Aggregate views subject to the share grant and analytics setting from spec 14. |

[Launch metrics](../../docs/product.md#launch-support-and-metrics) · [Share analytics](../phase-13-exports-publishing-and-comments/spec.md#analytics) · [Observability decision](../phase-5-environments-ci-and-staging/decisions.md#d-031--observability-email-and-llm-telemetry)
