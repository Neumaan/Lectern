# 11. Settle completed, failed and cancelled actions

Status: ready-for-agent

**What to build** — Every finished action charges the agreed amount once and returns the rest.

**Blocked by** — [10 Hold credits for an approved estimate](10-hold-credits.md)

[Phase 7 · Estimates, holds and settlement](../spec.md#estimates-holds-and-settlement) · [Decisions](../decisions.md#credits) Q10, Q15, Q21

- [ ] Implement every row of the settlement table except unknown cost, with one test per row and exact balances and ledger entries.
- [ ] Steps are marked started before their provider call. A cancelled action charges only started steps.
- [ ] When only some steps report usage, the charge adds their usage to the estimates of the other started steps and rounds once.
- [ ] The charge never exceeds the hold, and the excess is logged. A setting change after the hold does not alter the charge.
- [ ] Settling twice returns the first result. A later usage report changes internal cost records only.
- [ ] Released credits past their expiry expire at once. A hold still settles after paid access ends.

## Comments
