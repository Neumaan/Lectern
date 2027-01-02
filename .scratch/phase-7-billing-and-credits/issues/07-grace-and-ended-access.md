# 07. Handle a failed renewal and ended access

Status: done

**What to build** — An owner whose renewal fails keeps working through the grace days, then keeps only view, delete and revoke.

**Blocked by** — [06 Renew plans and grant credits every month](06-renew-and-grant-monthly.md)

[Phase 7 · Subscription states and paid access](../spec.md#subscription-states-and-paid-access) · [Decisions](../decisions.md#payment-problems-and-refunds) Q16

- [x] Paid access is computed from stored facts, the grace setting and a clock, with every boundary tested one second before and after.
- [x] Between the end of a period and Dodo's answer, the owner keeps access and the page says the renewal is being confirmed.
- [x] When grace ends, Lectern cancels the subscription in Dodo. Tests show no charge after access ends and no second subscription when the owner buys again.
- [x] During grace no new monthly credits arrive and unexpired pack credits still work. Paying restores the plan.
- [x] `@acme/authz` receives the computed state and the configured kept actions. Existing policy tests still pass.
- [x] The billing page shows the payment problem, the last day of grace and what remains available after it.

## Comments

- 2026-12-30. Built on local branch `phase7/grace-and-ended-access` and merged into `integration/phase7-billing`. Added pure `evaluateSubscriptionState`, `readSubscriptionState`, `endExpiredGrace`, Dodo `PATCH /subscriptions/:id` cancellation in client and fake, optional `keptActions` on `@acme/authz` `OwnerActor`, optional `subscription` on billing overview contract, configurable billing status copy, and `SubscriptionNotice` on `/app/billing`. Verified with 28/28 passing Vitest tests (`policy`, `access`, `subscription-state`, `customer`, `billing-routes`, `billing-page`, `content-copy`), `oxlint`, policy checks, `deps:check` (979 modules, 0 violations), and `tsc -b`.
- 2026-12-31. Review fixes on `fix/phase7-review-findings`: `cancelDodoSubscription` now throws on invalid IDs and returns confirmation; `endExpiredGrace` aborts on rejected PATCH and re-checks state under account lock; `evaluateSubscriptionState` returns `renewalStatus: "failed"` when `endedAt` follows expired grace; `keptActions: []` renders cleanly.
