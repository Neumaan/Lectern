# 27. Record access rules and billing runbooks

Status: ready-for-agent

**What to build** — A reviewer can check every billing route, and the owner can run billing from written steps.

**Blocked by** — [15 Upgrade an annual plan for the difference](15-upgrade-annual.md), [19 Apply a new price at each next renewal](19-apply-new-prices.md), [20 Remind owners about low and expiring credits](20-credit-reminders.md), [21 Update the payment card](21-update-card.md), [22 Show invoices and downloads](22-show-invoices.md), [23 Handle disputes and refunds](23-disputes-and-refunds.md), [24 Stop billing a disabled account](24-stop-renewal-on-ban.md), [25 Correct an account's credits by command](25-correct-credits.md), [26 Deliver Dodo and Brevo secrets to staging](26-provider-secrets-and-budgets.md), [34 Report billing problems to the owner](34-billing-report.md)

[Phase 7 · Routes and procedures](../spec.md#routes-and-procedures) · [Phase 7 · Refunds, disputes and bans](../spec.md#refunds-disputes-and-bans) · [Decisions](../decisions.md#screens-email-and-operations) Q18, Q19 · [Decisions](../decisions.md#payment-problems-and-refunds) Q16

- [ ] Reconcile the access review with every new route, table, database function and provider account.
- [ ] Write the Dodo setup runbook: products and why an old one stays until no subscriber uses it, grace days with cancel at the end, retry settings, how long refunds stay possible, which customer emails are on, automatic Visa refunds, portal cancellation settings and Adaptive Currency off.
- [ ] Write short runbooks for changing a price, issuing a refund, answering a dispute, reading the billing report, reconciling after a database restore, and the monthly payout check.
- [ ] Raise the dependency-rule change for `packages/email` for a human reviewer. Do not edit the protected file.

## Comments
