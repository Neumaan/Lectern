# Phase 7 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## D-025 — Billing and metering

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 17–18, 21, 25–29; techstack research set
- **Status:** accepted

### Decision

Dodo Payments is the merchant of record. Phase one offers three paid plans, monthly and annual billing, and separate credit top-ups through Dodo checkout. Guests can use a deck's share link under D-006. Plan keys and labels, billing intervals, Dodo product IDs, prices, supported buyer countries, currency rules, plan allowances, monthly credit grants, credit pack sizes and expiry periods are versioned runtime configuration. Checkout metadata carries the internal user ID. Verified billing events grant entitlements and credits idempotently.

### Consequences

Public signup and self-service Dodo checkout open at launch. Owner access to authoring requires an active paid subscription. V1 offers no free tier, free trial or free generation. Each account has one owner who holds its subscription. Offer self-service subscription cancellation. Publish the purchase refund policy and route refund requests through support. Organization billing, an unauthenticated sample-deck demo and automated 14-day pro-rata purchase refunds are out of V1.

All three plans offer the same editor, templates, brand kits, exports and sharing. Plans differ in credit allowances and usage limits. For each tier, the annual subscription costs less than twelve monthly payments and still issues monthly credit grants. The draft test catalog is approved. Final launch prices and quotas remain open. [Draft test catalog](../phase-0-scope-and-readiness/spec.md#draft-test-catalog)

USD is the default billing currency. For an eligible buyer country, use its configured currency when one is set. Use USD when the billing country has no currency override. Validate the configured market, price and currency against Dodo checkout. [Dodo country pricing](https://docs.dodopayments.com/features/localized-pricing)

Honor the subscription terms agreed at purchase for the paid term, including the price, currency and monthly credit amount. Newly published catalog values apply to new purchases. Disclose any term changes before renewal. [Subscription terms](../../GLOSSARY.md#language)

Billable AI actions are deck generation, AI slide insertion, AI revisions and Ask Deck. Show a credit estimate and require owner approval before starting each action. Brief clarification through A2UI, source research and outline drafting before Generate are included in the paid plan under configured limits. Manual editing, viewing and ordinary exports are outside the credit meter.

Reserve up to the approved estimate and release any unused credits at settlement. Show the available balance, upcoming expiry and estimated and final charges per action. Unused subscription and purchased credits expire at the grant's configured cutoff with no rollover. Each purchased pack has an expiry measured from its purchase date, independent of subscription renewal. Show the expiry before purchase and in the wallet. The pack expiry duration remains open.

Our Postgres ledger is the source of truth for credits. Settle each action once. Use confirmed billable usage when it is available at settlement and charge the approved estimate when a completed action has no usage report. Explain this fallback alongside the estimate. Close the reservation automatically when the result is saved. A later usage report can update internal usage records.

For a failed generation, release the full reservation when no provider cost was incurred. When confirmed billable usage is available, charge that usage and release the unused part. When the job incurred provider costs and the usage amount is missing, charge the approved estimate. Explain before approval that a failed generation can incur a charge. Settlement remains open when it is unknown whether the failed job incurred any provider cost, or when the owner cancels and usage is missing.

Cancellation stops renewal and preserves access through the paid period. After paid access expires, the owner can view or delete existing decks and revoke guest access. Editing, owner downloads, exports, publishing updates and AI actions require an active paid entitlement. Existing share links follow the [sharing controls](../phase-13-exports-publishing-and-comments/spec.md#link-controls).

On a full refund or confirmed payment reversal, remove the unused credits tied to that purchase through an audited ledger entry and recompute paid access from remaining valid purchases. Keep settled charges for completed work. The reversal creates no customer debt for spent credits.

All artifact types use the same credit balance and ledger. Pricing is configurable by billable action. Record the applicable pricing rule and version with each job so later changes cannot alter its charge. Credit prices for individual actions remain open.
