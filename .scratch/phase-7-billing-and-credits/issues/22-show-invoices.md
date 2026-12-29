# 22. Show invoices and downloads

Status: ready-for-agent

**What to build** — An owner finds every payment and refund, and downloads the invoice in Lectern.

**Blocked by** — [05 Grant access and credits from a verified payment](05-grant-access-and-credits.md)

[Phase 7 · Screens](../spec.md#screens) · [Phase 7 · Routes and procedures](../spec.md#routes-and-procedures) · [Decisions](../decisions.md#screens-email-and-operations) Q28

- [ ] `/app/billing/invoices` lists payments and refunds with date, item, amount and status.
- [ ] The API streams the PDF from Dodo for a payment that belongs to the signed-in owner. Another owner's payment answers the same 404 as a missing one.
- [ ] Downloads are never cached, and the page never exposes a Dodo link or key.

## Comments
