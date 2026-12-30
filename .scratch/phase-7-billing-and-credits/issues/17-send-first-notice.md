# 17. Send an email when paid access ends

Status: ready-for-agent

**What to build** — An owner whose access ends receives one clear email from Lectern.

**Blocked by** — [07 Handle a failed renewal and ended access](07-grace-and-ended-access.md), [33 Keep the billing address current](33-billing-address.md)

[Phase 7 · Email](../spec.md#email) · [Decisions](../decisions.md#screens-email-and-operations) Q18, Q30, Q32

- [x] Create `@acme/email` with the queue, templates, Brevo adapter and a fake Brevo server.
- [ ] Queue the message once in the transaction of the first sync or billing read that finds access ended. Ticket 18 adds the daily run. Delivery starts after commit and retries with growing delays.
- [x] Subject, body and on/off switch come from settings. Unknown placeholders are refused at publication, and values are escaped in HTML and text.
- [x] Logs contain the message key and outcome, never the address or body. `@acme/logger` hides Brevo's `api-key` header.

## Comments

- 2026-12-30. Built `@acme/email`, migration `0013_email_messages`, the Brevo settings and `tests/fakes/brevo.ts` on `phase7/email`. Tests on PGlite under the application role prove one message per key, rollback with the cause, two tenants, two instances delivering at once, a sender that dies after sending, doubling delays with an injected clock, switched-off notices, hostile values and an unknown placeholder. Publication already refused unknown placeholders in ticket 02.
- 2026-12-30. Brevo documents duplicate protection on its [batch email page](https://developers.brevo.com/docs/heterogenous-versions-batch-emails): `headers.idempotencyKey` must be a UUID, is remembered for 30 minutes, and a repeat gets `duplicate_parameter`. The message key is not a UUID, so each row stores its own `send_key`. A send without an answer repeats with the same key. A refused send gets a new one, because the page does not say whether a refusal uses up the key. The page's example is a single send, but only a real account can confirm it. Check it in ticket 28.
- 2026-12-30. Still open: nothing queues or delivers in the running app until ticket 07 adds the trigger. The API reads and checks the email settings at start, and the local stack gives it the fake server. Competing claims on real Postgres 18 are not yet tested. PGlite has one connection, so it does not exercise `SKIP LOCKED`. Adding `packages/email` to the server-only rule in `.dependency-cruiser.cjs` needs a human reviewer.
