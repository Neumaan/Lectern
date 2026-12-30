# 05. Grant access and credits from a verified payment

Status: ready-for-agent

**What to build** — A verified payment gives the owner their plan and credits exactly once, and the billing page shows them.

**Blocked by** — [04 Start checkout for a plan](04-start-plan-checkout.md)

[Phase 7 · Syncing from Dodo](../spec.md#syncing-from-dodo) · [Phase 7 · Subscription states and paid access](../spec.md#subscription-states-and-paid-access) · [Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Decisions](../decisions.md#credits) Q13 · [Decisions](../decisions.md#screens-email-and-operations) Q20

- [x] Add the migration for subscriptions, terms, payments, credit grants and the append-only ledger. The application role cannot update or delete ledger entries.
- [x] `POST /webhooks/dodo` verifies the signature and time over the raw body, reads Dodo, and stores the event and the sync result in one transaction without personal data. A failed sync stores nothing, so Dodo's retry works.
- [x] A signed event that matches nothing in Lectern is recorded as a mismatch and answered with success. `@acme/logger` hides the `webhook-signature` header.
- [x] Property test: any order and number of repeated events and syncs ends with one grant, the same state and the same ledger. A slow older read never undoes a newer one.
- [ ] A second paid checkout on the same account grants nothing and is recorded as a mismatch (verified on local integration branch; pending merge into `stage` and Postgres 18 check).

## Comments

- 2026-12-30. Built on local branch `phase7/payment-sync` and merged into `integration/phase7-billing`. Added `0015_subscriptions.sql`, shared `verifyStandardWebhook`, `purchaseSync`/`dodoWebhook` bounds, Dodo fake subscriptions/payments/webhook signing, `createOperations().syncPurchase`, `POST /webhooks/dodo`, and `docs/access-review.md`. Verified with 21/21 passing Vitest tests (including fast-check property test), `tsc -b`, `oxlint --type-aware --deny-warnings`, `complexity.ts`, `test-policy.ts`, `oxfmt --check`, and `deps:check` (974 modules, 0 violations). Real Postgres 18 role/lock/race verification runs in the final `pnpm db:verify:pg` pass.
