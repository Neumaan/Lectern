# 33. Keep the billing address current

Status: done

**What to build** — Dodo's and Lectern's emails always go to the owner's present sign-in address.

**Blocked by** — [05 Grant access and credits from a verified payment](05-grant-access-and-credits.md)

[Phase 7 · Email](../spec.md#email) · [Phase 7 · Checkout and orders](../spec.md#checkout-and-orders) · [Decisions](../decisions.md#screens-email-and-operations) Q18

- [x] The verified sign-in address is stored for notices and refreshed when billing opens, a checkout starts or the owner changes it in the profile.
- [x] A change updates the Dodo customer. If Dodo is unreachable, the sign-in change still succeeds and the next billing read tries again.
- [x] The address never appears in logs or stored events, and one account cannot read another's.

## Comments

- 2026-12-30. Built on local branch `phase7/billing-address` and merged into `integration/phase7-billing`. Added `updateNoticeAddress`, `syncCustomerAddress` (`PATCH /customers/:id` using `requestDodo` with zero email logging), Dodo fake `PATCH /customers/:id`, and wiring from `billing-routes.ts`, `account-preferences-routes.ts` email verification, and `apps/api/src/index.ts`. Verified with 30/30 passing Vitest tests (`dodo-customer`, `accounts`, `customer`, `billing-routes`, `account-preferences-routes`, `account-profile`), `oxlint`, policy checks, and `tsc -b`.
- 2026-12-31. Review fixes on `fix/phase7-review-findings`: reused `safeDodoId` from `dodo-records.ts` in `dodo-customer.ts`.
