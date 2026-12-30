# 10. Hold credits for an approved estimate

Status: done

**What to build** — Lectern can quote an AI action and hold its credits without ever overspending.

**Blocked by** — [06 Renew plans and grant credits every month](06-renew-and-grant-monthly.md)

[Phase 7 · Estimates, holds and settlement](../spec.md#estimates-holds-and-settlement) · [Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Decisions](../decisions.md#credits) Q9, Q10, Q22

- [x] A quote returns the Estimate and the higher amount to approve, using the credit rate, minimum and margin from settings.
- [x] A hold uses the credits that expire soonest, can span batches, and records its rate, margin and settings version.
- [x] Too few credits or no paid access returns a typed refusal with the available and needed amounts. Repeating an action key returns the first hold.
- [x] On Postgres 18, a property test with parallel holds never exceeds the balance.

## Comments

- 2026-12-30. Done on `phase7/credit-ledger`, ahead of tickets 05 and 06. `createWork` in `@acme/billing` quotes and holds. Paid access and the credit rules are functions the caller passes in, so tickets 05 and 07 still have to supply the real paid access. A hold also takes the amount the owner approved and is refused with `approval_exceeded` when newer settings ask for more. `pnpm db:verify:pg` passed on Postgres 18 with a property test of up to 12 parallel holds as `slides_app`. The same test fails when the account lock is removed.
