# 09. Open creation after the first payment

Status: ready-for-agent

**What to build** — A new owner goes from a confirmed first payment straight into creation, with short guidance.

**Blocked by** — [05 Follow a pending payment to its result](05-pending-payment.md), [07 Write a brief on the creation screen](07-compose-brief.md)

[Decisions](../decisions.md#signup-and-first-creation) Q10 · [Decisions](../decisions.md#round-3-creation-and-guidance) Q45–Q46 · [Decisions](../decisions.md#round-4-account-and-creation) Q68

- [ ] Only the confirmed first subscription opens `/app/create` automatically. Renewals, upgrades, packs and returning subscribers do not.
- [ ] Show short hints that can be dismissed, with no required tour. Text comes from settings.
- [ ] Save dismissed hints to the account so they stay dismissed on another device, and let the owner open them again.
- [ ] Browser test: pay on the fake page and land in creation. Sign in again and land on the dashboard.

## Comments
