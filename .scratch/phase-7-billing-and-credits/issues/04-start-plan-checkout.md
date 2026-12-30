# 04. Start checkout for a plan

Status: ready-for-agent

**What to build** — A signed-in owner chooses a plan on `/app/billing` and reaches Dodo's payment page.

**Blocked by** — [03 Refuse a catalog that disagrees with Dodo](03-check-catalog-against-dodo.md), [31 Show the plans on the billing page](31-show-plans.md)

[Phase 7 · Checkout and orders](../spec.md#checkout-and-orders) · [Phase 7 · Screens](../spec.md#screens) · [Decisions](../decisions.md#plans-and-prices) Q4, Q8

- [x] Add one migration for billing accounts and orders with row-level security enabled and forced.
- [x] Create one Dodo customer per account with the verified sign-in address, and do not let the checkout edit it.
- [x] Starting a checkout stores the offered terms and settings version, then opens a Dodo session with discounts and currency choice off. Repeating the request, or retrying after a timeout, returns the same session.
- [x] A plan without a product ID cannot be bought, and nothing can be bought while new sales are switched off. The page says so.
- [x] One account cannot read or use another account's order under the application role. The new procedures have access-review rows.
- [ ] Run the migration and tenant checks on Postgres 18, then merge into `stage`.

## Comments

- 2026-12-30. Built on the local `integration/phase7-billing` branch and not in `stage` yet. No live Dodo account was used. The fake follows the published docs. [What a live check must confirm](../../../docs/testing.md#buy-a-plan-locally)
  - Package tests with PGlite under the application role cover a timeout then a retry, two requests at once, a catalog change between two requests, and access from another account. The billing browser spec chooses a plan and reaches the payment page address. The migration did not run on the Postgres 18 suite.
  - An order can be continued for `CHECKOUT_SESSION_MINUTES`, 23 hours by default. After that, or once Dodo cannot confirm a session, the same request is refused and the page starts a new one. Dodo has no way to look up a session whose answer was lost.
  - Switching sales off also refuses a checkout that was already started. Dodo's own page stays open until it expires.
  - Dodo requires a customer name. The verified address is sent as the name, so no other personal detail leaves Lectern.
  - Dodo returns the owner to `/app/billing` and adds the address to that link. [Ticket 32](32-checkout-return.md) must move the return page and drop those values.
