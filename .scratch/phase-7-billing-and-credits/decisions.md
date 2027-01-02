# Phase 7 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## 36. Phase 7 billing, credits and transactional email

- **Grade:** C — answered by the owner in the Phase 7 grilling rounds on 2026-12-29
- **Status:** accepted

Later answers replace earlier ones. Each entry below is the final position.

### Configuration

- **Q1.** Plans, billing intervals and credit packs are lists of any length in settings. Three plans is launch data, not a rule in code. A key never changes. Hiding a plan or pack stops new sales and leaves current subscribers alone.
- **Q2.** The owner creates each Dodo product and enters its ID in settings. Publishing a catalog is refused when the price, currency or interval differs from Dodo. Each price change uses a new Dodo product.
- **Q3.** Prices, credit rates, packs, expiry, grace, thresholds, email switches and wording are **Runtime settings**. Dodo and Brevo endpoints and deadlines are **Deployment settings**. Secrets stay in Infisical. Webhook verification, charging once and the append-only ledger are fixed in code, because a switch could only weaken them.
- **Q29.** No new catalog form. Starting values live in `packages/config/defaults/plans.json`. The existing `/admin/config` page changes them live, and a published value overrides the file.
- Every number in this section is a starting value the owner can change.

### Plans and prices

- **Q4.** Launch in USD only. The country-currency test leaves Phase 7. Dodo's Adaptive Currency stays off.
- **Q5.** Prices exclude tax. Show "plus tax". Each price carries its own tax setting.
- **Q6, Q24, Q34, Q38.** An upgrade applies immediately. Unused credits stay until their original expiry. A monthly customer pays the full new price, starts a new credit month and gets the new plan's full monthly credits. An annual customer pays only the price difference for the time left, keeps the renewal date and gets the [extra credits for the rest of the credit month](spec.md#plan-changes) (Q38). A failed payment keeps the old plan. Downgrades and annual-to-monthly changes apply at the next renewal.
- **Q7, Q25, Q35.** A new price applies to every current subscriber from their next renewal, never inside a paid term. Annual subscribers change at their annual renewal. Publishing the price schedules this and sends one email automatically. The email does not delay the change.
- **Q8.** No discount codes in V1.
- **Q27.** Plans differ only by credits in Phase 7. Phase 11 adds limits on included clarification, research and outlines with the features that use them.

### Credits

- **Q9.** One credit covers $0.01 of provider cost, rounded up, with a minimum of 1 per action. Phase 11 sets final values from measured decks.
- **Q10, Q22.** Add a 25% margin to each estimate, hold that amount and return what is unused. The charge never exceeds the approved hold. Lectern absorbs and logs any excess.
- **Q11.** Test packs are 100 credits for $6, 500 for $28 and 1,500 for $80, each valid for 12 months.
- **Q12.** Only active subscribers buy or use packs. When a subscription ends, pack credits freeze while their expiry keeps running. They work again if the customer resubscribes in time.
- **Q13.** Customers see one balance. Spend the credits that expire soonest first.
- **Q14.** When it is unknown whether a failed job cost anything, hold the credits for up to 24 hours, then release them. Closes the first open settlement case.
- **Q15, Q21.** A cancelled job is charged for all AI work that had started. Use reported usage when available, otherwise the estimate for those steps. Steps that never started are free. Closes the second open settlement case.

### Payment problems and refunds

- **Q16.** A failed renewal gets 7 days of grace. Editing and exports keep working, and no new monthly credits arrive until payment succeeds. Normal expired access follows.
- **Q17.** An opened dispute freezes that purchase's unused credits and keeps access. A win restores them. A loss is treated as a full reversal.
- **Q37.** Replaces Q23. Unused credits are never refunded. Refund only when the law requires it or Lectern made a billing mistake, and staff set the amount. A full refund removes the unused credits of that purchase. After a partial refund, staff decide on the credits. State this before checkout and on the refund policy page. A dispute can still take back the full amount. Phase 14 has the policy checked legally. [Research](refund-research.md)
- **Q26.** Banning an account stops its renewal. Any refund is a staff decision. After restoration, renewal stays off until the customer turns it on.

### Screens, email and operations

- **Q18.** Dodo sends every payment email, including failed payments, which must be switched on. Lectern sends low credits, credits expiring, access ended and changed terms through Brevo.
- **Q19, Q28.** Lectern builds its own billing screens, including invoices. Dodo handles only card entry. Lectern does not link to Dodo's portal, and immediate cancellation is switched off there.
- **Q20.** Phase 7 builds the billing overview, credits, invoices and a basic checkout return. Phase 8 builds public pricing and onboarding. Phase 7 adds audited credit corrections as an owner command. The staff screen waits for Phase 14.
- **Q30.** Send the low-credit email at 20% of the monthly amount, once a month. Send pack expiry at 14 and 3 days before, and access ended on the day.
- **Q31.** One daily billing job runs inside the API process. It sends reminders, checks Dodo for missed events and lists mismatches for the owner.
- **Q32.** No new outside packages. `@acme/billing` and `@acme/email` call Dodo and Brevo through `@acme/http`. This replaces the planned Dodo SDK and React Email.

### Dodo account

- **Q33.** The seller is based in India, which Dodo [accepts](https://docs.dodopayments.com/miscellaneous/accepted-countries-and-territories).
- **Q36, open.** No Dodo approval is recorded. Dodo welcomes "SaaS & AI products" but lists AI content generation among categories that often require review, and it prohibits "stored value" without defining it. [Merchant acceptance](https://docs.dodopayments.com/miscellaneous/merchant-acceptance) The owner asks Dodo about AI decks and expiring in-app credits. Test-mode work continues meanwhile. Live payments wait for approval.

## D-025 — Billing and metering

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 17–18, 21, 25–29; techstack research set
- **Status:** accepted, amended by [section 36](#36-phase-7-billing-credits-and-transactional-email)

### Decision

Dodo Payments is the merchant of record. Phase one offers three paid plans, monthly and annual billing, and separate credit top-ups through Dodo checkout. Guests can use a deck's share link under D-006. Plan keys and labels, billing intervals, Dodo product IDs, prices, supported buyer countries, currency rules, plan allowances, monthly credit grants, credit pack sizes and expiry periods are versioned runtime configuration. Checkout metadata carries the order and tenant references. Verified events trigger a [sync of Dodo's current state](../../docs/adr/0013-billing-syncs-current-state.md) that grants access and credits once.

### Consequences

Public signup and self-service Dodo checkout open at launch. Authoring requires paid access, which continues during the grace period after a failed renewal (Q16). V1 offers no free tier, free trial or free generation. Each account has one owner who holds its subscription. Offer self-service subscription cancellation. Publish the purchase refund policy and route refund requests through support. Organization billing, an unauthenticated sample-deck demo and automated 14-day pro-rata purchase refunds are out of V1.

All plans offer the same editor, templates, brand kits, exports and sharing. Plans differ only in monthly credits in Phase 7. Phase 11 adds limits on included work (Q27). For each plan, the annual subscription costs less than twelve monthly payments and still issues monthly credit grants. The draft test catalog is approved. Final launch prices and quotas remain open. [Draft test catalog](../phase-0-scope-and-readiness/spec.md#draft-test-catalog)

V1 sells in USD only. Validate the configured price and currency against Dodo. Country currencies can be added later with [Dodo country pricing](https://docs.dodopayments.com/features/localized-pricing).

Honor the subscription terms agreed at purchase for the paid term, including the price, currency and monthly credit amount. Newly published values apply to new purchases at once and to current subscribers from their next renewal. Queue one email about the change before renewal. Delivery does not delay the change (Q35). [Subscription terms](../../GLOSSARY.md#language)

Billable AI actions are deck generation, AI slide insertion, AI revisions and Ask Deck. Show a credit estimate and require owner approval before starting each action. Brief clarification through A2UI, source research and outline drafting before Generate are included in the paid plan under configured limits. Manual editing, viewing and ordinary exports are outside the credit meter.

Reserve the estimate plus the configured margin, rounded up, with the owner's approval. Cap the charge at that reservation and release any unused credits at settlement (Q10, Q22). Show the available balance, upcoming expiry and estimated and final charges per action. Unused subscription and purchased credits expire at the grant's configured cutoff with no rollover. Each purchased pack has an expiry measured from its purchase date, independent of subscription renewal. Show the expiry before purchase and in the wallet. Packs start at 12 months.

Our Postgres ledger is the source of truth for credits. Settle each action once. Use confirmed billable usage when it is available at settlement and charge the approved estimate when a completed action has no usage report. Explain this fallback alongside the estimate. Close the reservation automatically when the result is saved. A later usage report can update internal usage records.

For a failed generation, release the full reservation when no provider cost was incurred. When confirmed billable usage is available, charge that usage and release the unused part. When the job incurred provider costs and the usage amount is missing, charge the approved estimate. Explain before approval that a failed generation can incur a charge. When it is unknown whether a failed job incurred any cost, release the hold after the configured deadline. When the owner cancels, charge only started steps, using reported usage where available and the estimate for each remaining started step (Q15, Q21).

Cancellation stops renewal and preserves access through the paid period. After paid access expires, the owner can view or delete existing decks and revoke guest access. Editing, owner downloads, exports, publishing updates and AI actions require an active paid entitlement. Existing share links follow the [sharing controls](../phase-13-exports-publishing-and-comments/spec.md#link-controls).

Unused credits are never grounds for a refund. Refund a payment only when required by law or to correct a Lectern billing mistake. Staff set the amount (Q37). On a full refund or confirmed payment reversal, remove the unused credits tied to that purchase through an audited ledger entry and recompute paid access from remaining valid purchases. After a partial refund, staff decide on the credits. Keep settled charges for completed work. The reversal creates no customer debt for spent credits.

All artifact types use the same credit balance and ledger. Pricing is configurable by billable action. Record the applicable pricing rule and version with each job so later changes cannot alter its charge. Phase 11 measures the final credit prices for individual actions.
