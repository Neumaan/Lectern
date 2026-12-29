# 12. Release holds whose cost stays unknown

Status: ready-for-agent

**What to build** — A failed action with unknown cost never locks an owner's credits for longer than the deadline.

**Blocked by** — [11 Settle completed, failed and cancelled actions](11-settle-holds.md)

[Phase 7 · Estimates, holds and settlement](../spec.md#estimates-holds-and-settlement) · [Decisions](../decisions.md#credits) Q14

- [ ] An unknown outcome keeps the hold open until the configured deadline, then releases it in full on the next wallet read.
- [ ] An action that never reports an outcome is treated the same way, with the deadline counted from its last started step or from the hold.
- [ ] Usage that arrives before the deadline settles normally. Usage that arrives after it changes no customer charge.
- [ ] The credits page explains that the amount is being checked and until when.

## Comments
