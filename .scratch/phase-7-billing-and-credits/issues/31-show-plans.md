# 31. Show the plans on the billing page

Status: done

**What to build** — A signed-in owner compares the plans on `/app/billing` before anything can be bought.

**Blocked by** — [02 Publish plans, packs and credit rules as settings](02-publish-billing-catalog.md)

[Phase 7 · Screens](../spec.md#screens) · [Phase 7 · Routes and procedures](../spec.md#routes-and-procedures) · [Decisions](../decisions.md#plans-and-prices) Q5, Q27 · [Decisions](../decisions.md#payment-problems-and-refunds) Q37

- [x] The page shows visible plans in their set order, with monthly and annual prices, monthly credits and the no-refund rule. Copy comes from settings.
- [x] Each price says "plus tax" or "tax included" from its own setting.
- [x] The workspace menu and command palette open the page. A signed-out visitor goes to `/sign-in` without a return URL, and sign-in opens `/app`. [Phase 5 Q53](../../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions) (updated to return to billing in Phase 7).
- [x] The page covers loading, empty and error states, keyboard use and screen readers. The new procedure has an access-review row.

## Comments

**2026-12-30.** Done on `t3/phase7-show-plans`.

- The browser spec `apps/web/src/billing-page.e2e.ts` passes against the built stack. It covers email and Google sign-in returning to billing, a hostile destination in the link, plan order, prices, credits, the no-refund rule, and the menu and palette by keyboard.
- `/app/billing` passes axe at every audited viewport. The bundle scan finds no provider cost or margin.
- `billing-page.test.tsx` covers loading, the retryable error, the empty catalog, published copy, both tax labels and an expired session.
- `billing-routes.test.ts` covers hidden plans, order, private fields, a signed-out caller, and a published change whose public copy is still pending. The access review has a row for the page and one for the procedure.
- Billing procedures live in `apps/api/src/billing-routes.ts` and `packages/api-contract/lib/billing.ts`, so later tickets add to those files.
- Only `/app/billing` survives sign-in, through the fixed marker in `BILLING_SIGN_IN_PATH`. Tickets 09, 22 and 32 add pages under it and need to extend that marker if a signed-out visitor should return to them.
- There is no buy button. Ticket 04 adds it to each price in `PlanCard`.
- The existing `workspace-screen`, `sign-in` and `sign-in-google` browser specs were not rerun, although the header gained a link and a button.
