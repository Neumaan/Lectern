# 07. Handle a failed renewal and ended access

Status: ready-for-agent

**What to build** — An owner whose renewal fails keeps working through the grace days, then keeps only view, delete and revoke.

**Blocked by** — [06 Renew plans and grant credits every month](06-renew-and-grant-monthly.md)

[Phase 7 · Subscription states and paid access](../spec.md#subscription-states-and-paid-access) · [Decisions](../decisions.md#payment-problems-and-refunds) Q16

- [ ] Paid access is computed from stored facts, the grace setting and a clock, with every boundary tested one second before and after.
- [ ] Between the end of a period and Dodo's answer, the owner keeps access and the page says the renewal is being confirmed.
- [ ] When grace ends, Lectern cancels the subscription in Dodo. Tests show no charge after access ends and no second subscription when the owner buys again.
- [ ] During grace no new monthly credits arrive and unexpired pack credits still work. Paying restores the plan.
- [ ] `@acme/authz` receives the computed state and the configured kept actions. Existing policy tests still pass.
- [ ] The billing page shows the payment problem, the last day of grace and what remains available after it.

## Comments
