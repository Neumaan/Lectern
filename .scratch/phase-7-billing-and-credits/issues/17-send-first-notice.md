# 17. Send an email when paid access ends

Status: ready-for-agent

**What to build** — An owner whose access ends receives one clear email from Lectern.

**Blocked by** — [07 Handle a failed renewal and ended access](07-grace-and-ended-access.md), [33 Keep the billing address current](33-billing-address.md)

[Phase 7 · Email](../spec.md#email) · [Decisions](../decisions.md#screens-email-and-operations) Q18, Q30, Q32

- [ ] Create `@acme/email` with the queue, templates, Brevo adapter and a fake Brevo server.
- [ ] The first sync or billing read that finds access ended queues the message once, in its own transaction. Ticket 18 adds the daily run. Delivery starts after commit and retries with growing delays.
- [ ] Subject, body and on/off switch come from settings. Unknown placeholders are refused at publication, and values are escaped in HTML and text.
- [ ] Logs contain the message key and outcome, never the address or body. `@acme/logger` hides Brevo's `api-key` header.

## Comments
