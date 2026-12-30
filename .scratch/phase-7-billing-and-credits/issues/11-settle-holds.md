# 11. Settle completed, failed and cancelled actions

Status: done

**What to build** — Every finished action charges the agreed amount once and returns the rest.

**Blocked by** — [10 Hold credits for an approved estimate](10-hold-credits.md)

[Phase 7 · Estimates, holds and settlement](../spec.md#estimates-holds-and-settlement) · [Decisions](../decisions.md#credits) Q10, Q15, Q21

- [x] Implement every row of the settlement table except unknown cost, with one test per row and exact balances and ledger entries.
- [x] Steps are marked started before their provider call. A cancelled action charges only started steps.
- [x] When only some steps report usage, the charge adds their usage to the estimates of the other started steps and rounds once.
- [x] The charge never exceeds the hold, and the excess is logged. A setting change after the hold does not alter the charge.
- [x] Settling twice returns the first result. A later usage report changes internal cost records only.
- [x] Released credits past their expiry expire at once. A hold still settles after paid access ends.

## Comments

- 2026-12-30. Done on `phase7/credit-ledger`. `packages/billing/tests/lib/pricing.test.ts` has one test per row of the settlement table with exact balances and entries. "Estimate" in the completed and failed rows is the whole approved Estimate, as D-025 says. Only a cancelled action, or one with some usage, counts started steps alone. An excess is stored in `credit_holds.excess` for ticket 34 and logged as a warning. No real AI action calls this until Phase 11.
