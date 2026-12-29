# 33. Keep the billing address current

Status: ready-for-agent

**What to build** — Dodo's and Lectern's emails always go to the owner's present sign-in address.

**Blocked by** — [05 Grant access and credits from a verified payment](05-grant-access-and-credits.md)

[Phase 7 · Email](../spec.md#email) · [Phase 7 · Checkout and orders](../spec.md#checkout-and-orders) · [Decisions](../decisions.md#screens-email-and-operations) Q18

- [ ] The verified sign-in address is stored for notices and refreshed when billing opens, a checkout starts or the owner changes it in the profile.
- [ ] A change updates the Dodo customer. If Dodo is unreachable, the sign-in change still succeeds and the next billing read tries again.
- [ ] The address never appears in logs or stored events, and one account cannot read another's.

## Comments
