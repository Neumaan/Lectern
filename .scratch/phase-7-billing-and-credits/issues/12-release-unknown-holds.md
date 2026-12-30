# 12. Release holds whose cost stays unknown

Status: ready-for-agent

**What to build** — A failed action with unknown cost never locks an owner's credits for longer than the deadline.

**Blocked by** — [11 Settle completed, failed and cancelled actions](11-settle-holds.md)

[Phase 7 · Estimates, holds and settlement](../spec.md#estimates-holds-and-settlement) · [Decisions](../decisions.md#credits) Q14

- [x] An unknown outcome keeps the hold open until the configured deadline, then releases it in full on the next wallet read.
- [x] An action that never reports an outcome is treated the same way, with the deadline counted from its last started step or from the hold.
- [x] Usage that arrives before the deadline settles normally. Usage that arrives after it changes no customer charge.
- [ ] The credits page explains that the amount is being checked and until when.

## Comments

- 2026-12-30. The first three boxes are proven on `phase7/credit-ledger` in `packages/billing/tests/lib/holds.test.ts`. The deadline of a reported unknown cost runs from that first report. The credits page box stays open for ticket 09, which builds the page. `readWallet` already returns `checking`, the amounts being checked and until when.
