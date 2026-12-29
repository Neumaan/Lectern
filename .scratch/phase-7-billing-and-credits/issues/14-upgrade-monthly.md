# 14. Upgrade a monthly plan now

Status: ready-for-agent

**What to build** — A monthly subscriber moves up at once, keeps unused credits and starts a new month or year.

**Blocked by** — [01 Prove Dodo's unclear behavior in test mode](01-prove-dodo-behavior.md), [08 Buy a credit pack](08-buy-credit-pack.md), [09 Show credits, expiry and history](09-show-credits-and-history.md), [13 Cancel a plan and undo it](13-cancel-and-undo.md)

[Phase 7 · Plan changes](../spec.md#plan-changes) · [Decisions](../decisions.md#plans-and-prices) Q24, Q34

- [ ] Offer higher monthly plans and annual plans. Before confirming, show the charge with tax, kept credits, added credits and new renewal date.
- [ ] After confirmed payment, old credits keep their expiry and the new plan's full credits are added once.
- [ ] A failed or pending payment keeps the old plan, terms and credits. An owner in grace or with a cancellation set is told to resolve it first.
- [ ] Dodo is told to keep the old plan when payment fails, and Lectern cancels the change Dodo leaves pending. A card that needs confirmation is completed on Dodo's payment page.
- [ ] Upgrades are refused while new sales are switched off. An upgrade replaces any pending change.
- [ ] Example test: 200 Starter credits left plus an upgrade to Plus gives 950.

## Comments
