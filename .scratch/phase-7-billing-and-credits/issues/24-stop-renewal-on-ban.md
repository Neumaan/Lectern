# 24. Stop billing a disabled account

Status: ready-for-agent

**What to build** — A banned customer is never charged again.

**Blocked by** — [13 Cancel a plan and undo it](13-cancel-and-undo.md), [18 Run billing checks once a day](18-daily-billing-run.md)

[Phase 7 · Refunds, disputes and bans](../spec.md#refunds-disputes-and-bans) · [Decisions](../decisions.md#payment-problems-and-refunds) Q26

- [ ] Disabling an account through the Clerk webhook stops the renewal in Dodo after the account change commits.
- [ ] If Dodo is unreachable, the ban still takes effect and the daily run stops the renewal later.
- [ ] Restoring the account leaves renewal off until the customer turns it on. No refund is issued automatically.

## Comments
