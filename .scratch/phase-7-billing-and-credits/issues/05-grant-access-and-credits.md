# 05. Grant access and credits from a verified payment

Status: ready-for-agent

**What to build** — A verified payment gives the owner their plan and credits exactly once, and the billing page shows them.

**Blocked by** — [04 Start checkout for a plan](04-start-plan-checkout.md)

[Phase 7 · Syncing from Dodo](../spec.md#syncing-from-dodo) · [Phase 7 · Subscription states and paid access](../spec.md#subscription-states-and-paid-access) · [Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Decisions](../decisions.md#credits) Q13 · [Decisions](../decisions.md#screens-email-and-operations) Q20

- [ ] Add the migration for subscriptions, terms, payments, credit grants and the append-only ledger. The application role cannot update or delete ledger entries.
- [ ] `POST /webhooks/dodo` verifies the signature and time over the raw body, reads Dodo, and stores the event and the sync result in one transaction without personal data. A failed sync stores nothing, so Dodo's retry works.
- [ ] A signed event that matches nothing in Lectern is recorded as a mismatch and answered with success. `@acme/logger` hides the `webhook-signature` header.
- [ ] Property test: any order and number of repeated events and syncs ends with one grant, the same state and the same ledger. A slow older read never undoes a newer one.
- [ ] A second paid checkout on the same account grants nothing and is recorded as a mismatch.

## Comments
