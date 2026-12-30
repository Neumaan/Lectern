# 31. Show the plans on the billing page

Status: ready-for-agent

**What to build** — A signed-in owner compares the plans on `/app/billing` before anything can be bought.

**Blocked by** — [02 Publish plans, packs and credit rules as settings](02-publish-billing-catalog.md)

[Phase 7 · Screens](../spec.md#screens) · [Phase 7 · Routes and procedures](../spec.md#routes-and-procedures) · [Decisions](../decisions.md#plans-and-prices) Q5, Q27 · [Decisions](../decisions.md#payment-problems-and-refunds) Q37

- [ ] The page shows visible plans in their set order, with monthly and annual prices, monthly credits and the no-refund rule. Copy comes from settings.
- [ ] Each price says "plus tax" or "tax included" from its own setting.
- [ ] The workspace menu and command palette open the page. A signed-out visitor goes to `/sign-in` without a return URL, and sign-in opens `/app`. [Phase 5 Q53](../../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions)
- [ ] The page covers loading, empty and error states, keyboard use and screen readers. The new procedure has an access-review row.

## Comments
