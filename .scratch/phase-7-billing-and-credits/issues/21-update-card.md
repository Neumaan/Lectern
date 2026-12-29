# 21. Update the payment card

Status: ready-for-agent

**What to build** — An owner replaces a card from the billing page, and a failed renewal recovers.

**Blocked by** — [07 Handle a failed renewal and ended access](07-grace-and-ended-access.md)

[Phase 7 · Screens](../spec.md#screens) · [Decisions](../decisions.md#screens-email-and-operations) Q19, Q28

- [ ] The billing page opens Dodo's card page and returns to billing. Lectern never receives card details.
- [ ] During grace, a successful update charges what is due and restores the plan after sync.
- [ ] A cancelled or failed update changes nothing and offers another try.

## Comments
