# 04. Start checkout for a plan

Status: ready-for-agent

**What to build** — A signed-in owner chooses a plan on `/app/billing` and reaches Dodo's payment page.

**Blocked by** — [03 Refuse a catalog that disagrees with Dodo](03-check-catalog-against-dodo.md), [31 Show the plans on the billing page](31-show-plans.md)

[Phase 7 · Checkout and orders](../spec.md#checkout-and-orders) · [Phase 7 · Screens](../spec.md#screens) · [Decisions](../decisions.md#plans-and-prices) Q4, Q8

- [ ] Add one migration for billing accounts and orders with row-level security enabled and forced.
- [ ] Create one Dodo customer per account with the verified sign-in address, and do not let the checkout edit it.
- [ ] Starting a checkout stores the offered terms and settings version, then opens a Dodo session with discounts and currency choice off. Repeating the request, or retrying after a timeout, returns the same session.
- [ ] A plan without a product ID cannot be bought, and nothing can be bought while new sales are switched off. The page says so.
- [ ] One account cannot read or use another account's order under the application role. The new procedures have access-review rows.

## Comments
