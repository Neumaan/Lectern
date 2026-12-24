# Phase 7 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Publish the three-tier test catalog through runtime configuration. For each tier, annual billing costs less than twelve monthly payments and still grants credits monthly. Verify USD default checkout and a configured country-specific currency against Dodo test mode. [Draft test catalog](../phase-0-scope-and-readiness/spec.md#draft-test-catalog)
2. Integrate Dodo test checkout and verified webhooks. Handle duplicate and out-of-order events, cancellation, expiry and full payment reversals. Preserve the agreed subscription terms for each paid term when publishing catalog updates. [Billing decision](decisions.md#consequences)
3. Build the wallet, pack expiry, append-only ledger and approval and reservation flow. Charge confirmed billable usage when available. Use the approved estimate for completed work with missing usage and failed generation with known provider cost but missing usage. Release the full hold after failed work with no cost. Late reports leave finalized customer charges unchanged.
4. Define which sender owns receipts and payment notices, then add the Brevo boundary in `@acme/email` and implement the approved transactional notices. Record payout and reporting handoff.
5. Record the two undecided settlement branches for resolution before Phase 11. Confirm final commercial values and pack lifetime before the launch configuration is published.

## Spec 5. Plans, subscriptions, and checkout

**Depends on.** Specs 4, 18, 19, 20, 26.

**Covers.** Define three paid tiers with common features, allowances, monthly and discounted annual billing, monthly credit grants, first checkout, renewals, receipts, self-service cancellation and access expiry. Dodo events grant entitlements and credits once. [Billing decision](decisions.md#d-025--billing-and-metering)

**Related sources.** [Access and checkout](../phase-8-public-website-and-onboarding/spec.md#access-and-checkout) · [Account and billing](../phase-8-public-website-and-onboarding/spec.md#account-and-billing) · [Plan tiers and intervals · Q38–Q39](../../docs/archive/research/early-grilling.md#index-round-6-decisions) · [Paid terms and payment reversals · Q7–Q8](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness)

**Done when.** A provider-approved test payment grants the expected access and credits. Duplicate and out-of-order events preserve the correct subscription state. Annual plans issue credits monthly and expired owners have the agreed access.

**Open or to verify.** Exact prices, plan allowances, the launch catalog and provider-approved payment evidence remain open.

## Spec 6. Credit wallet and settlement

**Depends on.** Specs 5, 18, 19, 20.

**Covers.** Specify estimates and owner approval, reservations, action prices, usage settlement, top-up expiry, ledger history and balance display. Apply the approved estimate to completed actions missing usage and failed jobs with known provider cost but missing usage. Release the full hold if no provider cost was incurred. [Settlement rules](decisions.md#consequences)

**Related sources.** [Account and billing](../phase-8-public-website-and-onboarding/spec.md#account-and-billing) · [Panels, dialogs and route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states) · [Approval, expiry and settlement · Q40–Q43](../../docs/archive/research/early-grilling.md#index-round-6-decisions) · [Credit rules · Q110–Q114](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Credit reversals · Q8](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [D-025](decisions.md#d-025--billing-and-metering)

**Done when.** Tests show exact balances and ledger entries for completed, failed, cancelled and concurrently retried work wherever a settlement rule is agreed. A late usage report leaves a finalized customer charge unchanged.

**Open or to verify.** Decide action prices, pack lifetime, settlement when failed-job cost is unknown, and settlement when a cancelled job has missing usage.

## Spec 25. Transactional email and service communications

**Depends on.** Specs 4, 5 and 20 for the Brevo boundary and initial notices in Phase 7. Job notices in Phase 11 use spec 10.

**Covers.** Define applicable account, payment, job and security notices, delivery failures, and maintenance or service-status communications. Use Brevo through `@acme/email` for transactional email and maintain delivery and privacy boundaries. [Email decision](../phase-5-environments-ci-and-staging/decisions.md#d-031--observability-email-and-llm-telemetry)

**Related sources.** [Public website and help](../phase-8-public-website-and-onboarding/spec.md#public-website-and-help) · [Account and billing](../phase-8-public-website-and-onboarding/spec.md#account-and-billing) · [Brevo selection · Q51](../../docs/archive/research/early-grilling.md#19-catalog-decisions-q49q53) · [Renewal disclosures · Q7](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [D-024](../phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) · [D-025](decisions.md#d-025--billing-and-metering)

**Done when.** Approved test flows exercise required sends and failure states, and logs and mail content contain only the intended data.

**Open or to verify.** Finalize event triggers, wording, send ownership between providers and the application, sender identity and verified delivery.

## Spec 26. Launch markets, pricing, and finance

**Depends on.** Spec 2.

**Covers.** Set launch regions and currencies, plan pricing and allowances, unit economics and credit pack assumptions. Define merchant responsibilities, payouts, reporting and bookkeeping with Dodo as merchant of record. [Billing decision](decisions.md#d-025--billing-and-metering) · [Launch operations](../../docs/product.md#launch-support-and-metrics)

**Related sources.** [Test catalog and country currency](../phase-0-scope-and-readiness/decisions.md#28-phase-0-scope-and-billing-sign-off) · [Pricing intervals and pack expiry · Q38–Q42](../../docs/archive/research/early-grilling.md#index-round-6-decisions) · [Paid-term terms and reversals · Q7–Q8](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness)

**Done when.** The supported market and currency list, price and allowance catalog, merchant responsibilities and reporting handoff are agreed and consistent with checkout.

**Open or to verify.** Confirm launch markets, exact commercial values, provider eligibility and finance ownership. Spec 5 can exercise approved test prices before the live catalog is final.
