# 21. Update the payment card

Status: done

**What to build** — An owner replaces a card from the billing page, and a failed renewal recovers.

**Blocked by** — [07 Handle a failed renewal and ended access](07-grace-and-ended-access.md)

[Phase 7 · Screens](../spec.md#screens) · [Decisions](../decisions.md#screens-email-and-operations) Q19, Q28

- [x] The billing page opens Dodo's card page and returns to billing. Lectern never receives card details.
- [x] During grace, a successful update charges what is due and restores the plan after sync.
- [x] A cancelled or failed update changes nothing and offers another try.

## Comments

- 2026-12-31. Built on local branch `phase7/update-card`. Added Dodo `POST /subscriptions/:id/update-payment-method` in `tests/fakes/dodo-records.ts`, `tests/fakes/dodo.ts`, and `packages/billing/lib/dodo-records.ts` (origin-checked hosted URL, `type: "new"`, `allowed_payment_method_types: ["card"]`, idempotency key). Added `customer.updatePaymentMethod`, `billingContract.card.update` (`POST /private/rpc/billing/card/update`, strict `{ requestKey }` schema, write-limited), `apps/api/src/billing-routes.ts` handler, `docs/access-review.md` entry, configurable copy keys in `@acme/config`, and `apps/web/src/billing-card-update.tsx` wired into `/app/billing`.
- Verified with `card-update.test.ts`, `billing-card-update.test.ts`, `billing-card-update.test.tsx`, `access-review.test.ts`, existing billing/config/dodo-records tests, `tsc -b`, and `pnpm check:changed`.
