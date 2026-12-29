# 16. Downgrade or shorten the plan at renewal

Status: ready-for-agent

**What to build** — An owner chooses a smaller plan or monthly billing now, and it starts at the next renewal.

**Blocked by** — [01 Prove Dodo's unclear behavior in test mode](01-prove-dodo-behavior.md), [14 Upgrade a monthly plan now](14-upgrade-monthly.md)

[Phase 7 · Plan changes](../spec.md#plan-changes) · [Decisions](../decisions.md#plans-and-prices) Q6

- [ ] The page shows the pending change and its date, and lets the owner replace or remove it.
- [ ] Current credits, access and price stay the same until renewal. The new terms and credits start with the confirmed renewal payment.
- [ ] When the renewal payment fails, Dodo drops the change and retries the current plan. The page says so, and Lectern schedules the change again after payment.
- [ ] Only one pending change exists, in Lectern and in Dodo, after repeated or competing requests.

## Comments
