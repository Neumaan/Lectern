# 13. Cancel a plan and undo it

Status: done

**What to build** — An owner cancels in Lectern, keeps access until the paid period ends, and can change their mind before then.

**Blocked by** — [07 Handle a failed renewal and ended access](07-grace-and-ended-access.md)

[Phase 7 · Subscription states and paid access](../spec.md#subscription-states-and-paid-access) · [Phase 7 · Screens](../spec.md#screens) · [Decisions](../decisions.md#screens-email-and-operations) Q19

- [x] Cancelling asks for confirmation, shows the end date and what remains afterwards, and stops the renewal in Dodo.
- [x] Undo restores the renewal until the period ends. After that, the page offers the plans again.
- [x] An annual plan that is ending still grants its monthly credits. Repeated clicks and a Dodo timeout end in one correct state.

## Comments

- 2026-12-31. Built on branch `phase7/cancel-and-undo` following TDD. Added `setDodoCancelAtPeriodEnd` in `@acme/billing/lib/dodo-records.ts`, `setSubscriptionCancellation` in `subscription-state.ts`, and `cancelSubscription` / `undoCancellation` on `createCustomer`. Added `subscription.cancel` and `subscription.undo` write procedures to `@acme/api-contract`, mounted them in `apps/api/src/billing-routes.ts`, and documented them in `docs/access-review.md`. Added cancel/undo copy keys in `@acme/config` and `SubscriptionPanel` in `apps/web/src/billing-subscription.tsx` with confirmation showing end date and kept actions, retry key reuse, and plan list restored after period end. Verified with Vitest (`cancel-and-undo`, `customer`, `subscription-state`, `billing-cancellation-routes`, `billing-routes`, `access-review`, `content-copy`, `billing` contract, `billing-page`), `oxfmt`, `oxlint --type-aware --deny-warnings`, `complexity.ts`, and `pnpm typecheck`.
