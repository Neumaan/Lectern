# 15. Upgrade an annual plan for the difference

Status: ready-for-agent

**What to build** — An annual subscriber pays only for the better plan's extra value over the time left.

**Blocked by** — [01 Prove Dodo's unclear behavior in test mode](01-prove-dodo-behavior.md), [14 Upgrade a monthly plan now](14-upgrade-monthly.md)

[Phase 7 · Plan changes](../spec.md#plan-changes) · [Decisions](../decisions.md#plans-and-prices) Q38

- [ ] The charge is the price difference for the time left, and the renewal date stays the same.
- [ ] The current credit month receives the extra credits in proportion to its days left, rounded up. The next month grants the full new amount, once.
- [ ] When the difference is below Dodo's minimum charge, the page offers the change at the next renewal.
- [ ] Tests cover an upgrade at the start of the year, with 11 months left at about $132 before tax, and minutes before a credit month ends.

## Comments
