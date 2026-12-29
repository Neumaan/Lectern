# 32. Return from checkout to a clear result

Status: ready-for-agent

**What to build** — After paying, the owner returns to Lectern and sees what happened.

**Blocked by** — [05 Grant access and credits from a verified payment](05-grant-access-and-credits.md)

[Phase 7 · Checkout and orders](../spec.md#checkout-and-orders) · [Phase 7 · Screens](../spec.md#screens) · [Decisions](../decisions.md#screens-email-and-operations) Q20

- [ ] The page syncs its order and shows pending, confirmed or failed, with the next step for each.
- [ ] It ignores Dodo's query parameters and removes them from the address. The return alone grants nothing.
- [ ] Another owner's order answers the same 404 as a missing one.
- [ ] Browser test: choose a plan, pay on the fake page, return and see the plan and balance. A second test returns before the event arrives.

## Comments
