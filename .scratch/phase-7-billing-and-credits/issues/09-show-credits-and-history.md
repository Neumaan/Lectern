# 09. Show credits, expiry and history

Status: ready-for-agent

**What to build** — An owner sees one balance, what expires next and every credit movement.

**Blocked by** — [06 Renew plans and grant credits every month](06-renew-and-grant-monthly.md)

[Phase 7 · Screens](../spec.md#screens) · [Phase 7 · Credits and the ledger](../spec.md#credits-and-the-ledger) · [Decisions](../decisions.md#credits) Q13

- [ ] `/app/billing/credits` shows the available and held credits, each batch with its expiry, and a paged history from the ledger.
- [ ] Entries for AI actions show the Estimate and final charge. Until Phase 11 adds actions, tests create them through the billing package.
- [ ] The page covers loading, empty, error and ended-access states, keyboard use and screen readers.

## Comments
