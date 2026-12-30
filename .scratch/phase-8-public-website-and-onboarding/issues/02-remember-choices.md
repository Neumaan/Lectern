# 02. Remember a chosen plan through sign-up

Status: ready-for-agent

**What to build** — A visitor picks a plan on the public site, signs up, and finds that plan waiting at `/app`.

**Blocked by** — [Phase 7 · 31 Show the plans on the billing page](../../phase-7-billing-and-credits/issues/31-show-plans.md)

[Decisions](../decisions.md#signup-and-first-creation) Q5, Q16–Q17 · [Decisions](../decisions.md#round-3-pricing-and-checkout-recovery) Q38–Q39 · [Decisions](../decisions.md#round-5-decisions) Q78

- [ ] Add a workspace route that accepts plan, interval, template and example keys, checks each one against published settings, remembers the valid ones on the workspace host and opens `/sign-up`. Ignore unknown keys and any redirect address.
- [ ] Keep the choices for 24 hours by default as a **Runtime setting**. Set no cookie on a shared parent domain. `/sign-up` still reads only the invitation ticket.
- [ ] Signed-in customers skip sign-up. A template opens creation with **Paid access**. A plan opens billing with a live subscription. Otherwise both open plan selection.
- [ ] Browser test: pick a plan, sign up with an email code and again with Google, and see the same plan and interval. A second test lets the choice expire.

## Comments
