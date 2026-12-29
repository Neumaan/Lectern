# 34. Report billing problems to the owner

Status: ready-for-agent

**What to build** — The project owner is told when billing needs attention and can list the cases.

**Blocked by** — [18 Run billing checks once a day](18-daily-billing-run.md)

[Phase 7 · Owner commands](../spec.md#owner-commands) · [Phase 7 · Daily billing run](../spec.md#daily-billing-run) · [Decisions](../decisions.md#screens-email-and-operations) Q31

- [ ] The command lists mismatches, second subscriptions, partial refunds, failed emails and excess usage without names or addresses. It runs only with the owner's direct database credentials.
- [ ] A daily run with new findings sends one count to the existing error monitoring. A run without new findings sends nothing.
- [ ] A case leaves the list once Dodo and Lectern agree, or the owner marks it handled with a reason.

## Comments
