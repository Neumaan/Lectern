# 05. Follow a pending payment to its result

Status: ready-for-agent

**What to build** — An owner whose payment is still processing sees it resolve, or leaves and finds its status later.

**Blocked by** — [Phase 7 · 32 Return from checkout to a clear result](../../phase-7-billing-and-credits/issues/32-checkout-return.md)

[Decisions](../decisions.md#round-3-pricing-and-checkout-recovery) Q40–Q41 · [Phase 8 · Access and checkout](../spec.md#access-and-checkout)

- [ ] The return page checks after three seconds, waits longer each time and stops after two minutes. Timings are **Runtime settings**. Then offer **Check again** and support.
- [ ] Show the pending payment on `/app` and `/app/billing`. Refuse a second plan purchase while it is unresolved.
- [ ] Time alone never marks a payment as failed.
- [ ] Test with an injected clock. Browser test: leave the return page, open billing, receive the event and see the plan.

## Comments
