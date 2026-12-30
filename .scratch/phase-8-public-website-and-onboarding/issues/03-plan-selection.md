# 03. Choose a plan at /app before the first purchase

Status: ready-for-agent

**What to build** — An owner without a subscription sees the plans when they open the workspace.

**Blocked by** — [02 Remember a chosen plan through sign-up](02-remember-choices.md), [Phase 7 · 04 Start checkout for a plan](../../phase-7-billing-and-credits/issues/04-start-plan-checkout.md)

[Decisions](../decisions.md#signup-and-first-creation) Q5, Q16–Q17 · [Decisions](../decisions.md#round-4-account-and-creation) Q66 · [Phase 8 · Signed-in workspace](../spec.md#signed-in-workspace)

- [ ] `/app` shows plan selection until the first purchase, with any remembered plan and interval already selected and changeable.
- [ ] When the price changed since the choice, show the old and new terms and ask for confirmation before checkout.
- [ ] When a chosen plan or template is gone, say which one, keep the other valid choices and ask for a replacement. Never pick one silently.
- [ ] An owner whose subscription ended keeps the Phase 7 access rules and does not see first-time wording.
- [ ] Cover loading, empty and error states, keyboard use and screen readers.

## Comments
