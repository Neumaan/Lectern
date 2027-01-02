# 06. Renew plans and grant credits every month

Status: done

**What to build** — Monthly and annual subscribers receive fresh credits each credit month, and unused plan credits expire.

**Blocked by** — [05 Grant access and credits from a verified payment](05-grant-access-and-credits.md)

[Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Phase 7 · Subscription states and paid access](../spec.md#subscription-states-and-paid-access) · [Decisions](../decisions.md#credits) Q12, Q13 · [Decisions](../decisions.md#plans-and-prices) Q7

- [x] A confirmed monthly renewal starts a new term and grants its credits once. The previous month's plan credits expire with no rollover.
- [x] An annual plan grants each month when the wallet is read or credits are held, with no timer. Past months are not granted late.
- [x] Tests cover purchases on the 29th, 30th and 31st, a leap year, all twelve months of an annual plan, and two reads at the same moment.
- [x] Reading billing after a period has ended syncs first, so a late event does not show the wrong state.
- [x] A renewal uses the terms agreed or scheduled for the product Dodo charged. An unknown product keeps access and the agreed credits, and is recorded as a mismatch.

## Comments

- 2026-12-30. Built on local branch `phase7/renewals` and merged into `integration/phase7-billing`. Added `creditMonthIndex`, annual credit-month granting inside `openWallet` under the account lock, `product_cart` parsing on Dodo payments, latest-succeeded payment selection and `unknown_renewal_product` mismatch recording in `syncPurchase`, and post-period-end sync on `overview(tenantId)`. Verified with 29/29 passing Vitest tests across `access`, `renewals`, `sync`, `ledger`, `wallet`, `customer`, and `billing-routes`.
