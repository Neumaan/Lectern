# 09. Show credits, expiry and history

Status: done

**What to build** — An owner sees one balance, what expires next and every credit movement.

**Blocked by** — [06 Renew plans and grant credits every month](06-renew-and-grant-monthly.md)

[Phase 7 · Screens](../spec.md#screens) · [Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Decisions](../decisions.md#credits) Q13

- [x] `/app/billing/credits` shows the available and held credits, each batch with its expiry, and a paged history from the ledger.
- [x] Entries for AI actions show the Estimate and final charge. Until Phase 11 adds actions, tests create them through the billing package.
- [x] The page covers loading, empty, error and ended-access states, keyboard use and screen readers.

## Comments

- 2026-12-31. Built on local branch `phase7/show-credits-and-history`. Added `APP_ROUTES.billingCredits` (`/app/billing/credits`), published credits copy keys in `@acme/config`, `POST /private/rpc/billing/credits` contract and read-path classification in `@acme/api-contract`, `customer.credits` in `@acme/billing` (backed by `readWallet`, `readHistory` and `readSubscriptionState` under tenant context), the API route handler in `apps/api`, `BillingCreditsPage` (`billing-credits-page.tsx` and `billing-credits-sections.tsx`) in `apps/web` registered in `main.tsx`, and audit entries in `docs/access-review.md` and `config/ui-routes.ts`. Verified with unit/integration/component tests covering wallet balance, expiry batches, frozen/checking states, AI action Estimate and final charge, paged ledger navigation, tenant isolation, loading/empty/error/ended-access states, keyboard-focusable tables and pagination, and screen-reader roles.
