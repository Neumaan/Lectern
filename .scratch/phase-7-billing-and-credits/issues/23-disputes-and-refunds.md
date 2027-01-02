# 23. Handle disputes and refunds

Status: ready-for-agent

**What to build** — Credits follow the money when a payment is disputed or refunded.

**Blocked by** — [01 Prove Dodo's unclear behavior in test mode](01-prove-dodo-behavior.md), [08 Buy a credit pack](08-buy-credit-pack.md), [13 Cancel a plan and undo it](13-cancel-and-undo.md)

[Phase 7 · Refunds, disputes and bans](../spec.md#refunds-disputes-and-bans) · [Decisions](../decisions.md#payment-problems-and-refunds) Q17, Q37

- [ ] An open dispute freezes the unused credits of that purchase and keeps paid access. A win unfreezes them.
- [ ] A lost dispute or full refund removes the purchase's unused credits once and recomputes paid access from what remains valid. Spent credits stay settled and create no debt.
- [ ] A reversed plan payment also stops the renewal in Dodo. Access and terms from an earlier valid payment continue until their own end.
- [ ] A partial refund leaves credits unchanged until staff decide whether to correct them. Record it for the billing report.
- [ ] Tests cover credits held during a dispute and a refund, a refunded upgrade, a refund after part of a pack was spent, and repeated or reordered events.

## Comments
