# 19. Apply a new price at each next renewal

Status: ready-for-agent

**What to build** — Publishing a price schedules it for each subscriber's next renewal and queues one email. Delivery does not delay the change.

**Blocked by** — [16 Downgrade or shorten the plan at renewal](16-change-at-renewal.md), [18 Run billing checks once a day](18-daily-billing-run.md)

[Phase 7 · Price changes](../spec.md#price-changes) · [Decisions](../decisions.md#plans-and-prices) Q7, Q25, Q35

- [ ] After publication and in each daily run, compare every renewing subscription with the published price and monthly credits, and schedule the difference in Dodo.
- [ ] Queue one "price is changing" email per subscriber, renewal date and new terms, with the old and new price, credits and date. A change of credits alone sends it too, without a change in Dodo.
- [ ] The current term's price and credits never change. Annual subscribers change at their annual renewal.
- [ ] A rollback removes or replaces the scheduled change. A pending downgrade uses its target's newest price. Hiding a plan, or replacing a product at the same price and credits, changes nobody.
- [ ] Subscriptions that are ending are skipped, and those in grace are retried after payment. If Dodo drops the change because the renewal payment failed, it is scheduled again for the following renewal.

## Comments
