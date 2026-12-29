# 10. Hold credits for an approved estimate

Status: ready-for-agent

**What to build** — Lectern can quote an AI action and hold its credits without ever overspending.

**Blocked by** — [06 Renew plans and grant credits every month](06-renew-and-grant-monthly.md)

[Phase 7 · Estimates, holds and settlement](../spec.md#estimates-holds-and-settlement) · [Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Decisions](../decisions.md#credits) Q9, Q10, Q22

- [ ] A quote returns the Estimate and the higher amount to approve, using the credit rate, minimum and margin from settings.
- [ ] A hold uses the credits that expire soonest, can span batches, and records its rate, margin and settings version.
- [ ] Too few credits or no paid access returns a typed refusal with the available and needed amounts. Repeating an action key returns the first hold.
- [ ] On Postgres 18, a property test with parallel holds never exceeds the balance.

## Comments
