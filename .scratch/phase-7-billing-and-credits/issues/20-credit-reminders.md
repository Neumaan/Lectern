# 20. Remind owners about low and expiring credits

Status: ready-for-agent

**What to build** — An owner hears once when credits run low, and before unused pack credits expire.

**Blocked by** — [08 Buy a credit pack](08-buy-credit-pack.md), [11 Settle completed, failed and cancelled actions](11-settle-holds.md), [18 Run billing checks once a day](18-daily-billing-run.md)

[Phase 7 · Email](../spec.md#email) · [Decisions](../decisions.md#screens-email-and-operations) Q30

- [ ] The low-credit email is queued when a charge takes the available balance, packs included, to the threshold share of the plan's monthly credits, once per credit month.
- [ ] Pack reminders are sent on each configured day, only while credits remain, and list the amount and date.
- [ ] A switched-off notice sends nothing. A missed daily run sends one current reminder, not a backlog.

## Comments
