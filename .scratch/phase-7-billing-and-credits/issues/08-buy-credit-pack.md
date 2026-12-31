# 08. Buy a credit pack

Status: done

**What to build** — An owner with paid access buys extra credits and sees when they expire before paying.

**Blocked by** — [07 Handle a failed renewal and ended access](07-grace-and-ended-access.md)

[Phase 7 · Checkout and orders](../spec.md#checkout-and-orders) · [Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Decisions](../decisions.md#credits) Q11, Q12

- [x] The purchase shows the credits, price, expiry date and no-refund rule before checkout.
- [x] A confirmed payment grants the pack once, with expiry counted from the purchase date and unaffected by plan renewal.
- [x] Buying is refused without paid access or while new sales are switched off. A payment confirmed just after access ended still grants the pack, unusable until the owner subscribes again. After access ends, the credits are shown but unusable while their expiry continues, and they work again after resubscribing in time.

## Comments

- 2026-12-31. Built on local branch `phase7/buy-credit-pack` (from `integration/phase7-billing` at `da54e6c4`):
  - `packages/billing`: broadened `Offer` and `insertOrder` for `kind: "pack"` (`valid_days`, null `interval_months`), added `paid_access_required` checkout guard under `lockAccount`, added `applyPackGrant` on `sync` before the subscription-only early return, exposed visible `packs` (without product IDs) and optional `credits: { available, usable }` on `overview`, and added `startPackCheckout`.
  - `packages/api-contract`, `apps/api`, `docs/access-review.md`: added `POST /private/rpc/billing/checkout/pack`, `packs` and `credits` on `billing.overview`, `paid_access_required` refusal, and the access-review row.
  - `packages/config`, `apps/web`: added configurable pack and credit-status copy, generalized `useCheckout` for plan and pack checkouts, and added `apps/web/src/billing-packs.tsx` showing credits, price, expiry date, and no-refund rule via `aria-describedby` before checkout, plus unusable-credit notice after access ends.
  - Verified with Vitest (`packs`, `customer`, `orders`, `checkout`, `sync`, `billing-routes`, `checkout-routes`, `billing-page`, `billing-packs`, `billing-checkout`, `content-copy`), `oxfmt`, `oxlint --type-aware --deny-warnings`, `pnpm quality`, and `pnpm typecheck`. No live Dodo account or Postgres 18 suite was run; tests use PGlite under the application role and the approved Dodo fake.
