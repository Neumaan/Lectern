# 08. Buy a credit pack

Status: ready-for-agent

**What to build** — An owner with paid access buys extra credits and sees when they expire before paying.

**Blocked by** — [07 Handle a failed renewal and ended access](07-grace-and-ended-access.md)

[Phase 7 · Checkout and orders](../spec.md#checkout-and-orders) · [Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Decisions](../decisions.md#credits) Q11, Q12

- [ ] The purchase shows the credits, price, expiry date and no-refund rule before checkout.
- [ ] A confirmed payment grants the pack once, with expiry counted from the purchase date and unaffected by plan renewal.
- [ ] Buying is refused without paid access or while new sales are switched off. A payment confirmed just after access ended still grants the pack, unusable until the owner subscribes again. After access ends, the credits are shown but unusable while their expiry continues, and they work again after resubscribing in time.

## Comments
