# 28. Verify billing on staging with Dodo test mode

Status: ready-for-human

**What to build** — The release owner shows that real test payments behave as they do offline.

**Blocked by** — [27 Record access rules and billing runbooks](27-access-review-and-runbooks.md)

[Phase 7 · Testing Decisions](../spec.md#testing-decisions) · [Phase 7 · Completion evidence](../spec.md#completion-evidence) · [Decisions](../decisions.md#dodo-account) Q36 · [Decisions](../decisions.md#screens-email-and-operations) Q18, Q31

- [ ] **Needs live accounts.** Complete the staging products, secrets and webhook from the runbook.
- [ ] Buy a monthly plan, an annual plan and a pack with test cards. Confirm access, credits and one receipt for each.
- [ ] Upgrade, downgrade, cancel and undo. Fail one renewal with the test card, then recover it with a new card.
- [ ] Publish a new test price and confirm that it applies at the next renewal after one email.
- [ ] Refund one plan payment and confirm that no renewal follows. Open one dispute with the test bank account.
- [ ] Stop the webhook, pay for a new plan without returning to Lectern, and confirm that the daily run repairs it.
- [ ] Confirm one delivered Brevo email from the real sender. Record dates and outcomes only.

## Comments
