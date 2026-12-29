# 13. Cancel a plan and undo it

Status: ready-for-agent

**What to build** — An owner cancels in Lectern, keeps access until the paid period ends, and can change their mind before then.

**Blocked by** — [07 Handle a failed renewal and ended access](07-grace-and-ended-access.md)

[Phase 7 · Subscription states and paid access](../spec.md#subscription-states-and-paid-access) · [Phase 7 · Screens](../spec.md#screens) · [Decisions](../decisions.md#screens-email-and-operations) Q19

- [ ] Cancelling asks for confirmation, shows the end date and what remains afterwards, and stops the renewal in Dodo.
- [ ] Undo restores the renewal until the period ends. After that, the page offers the plans again.
- [ ] An annual plan that is ending still grants its monthly credits. Repeated clicks and a Dodo timeout end in one correct state.

## Comments
