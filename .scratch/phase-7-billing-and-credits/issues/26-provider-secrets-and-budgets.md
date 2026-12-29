# 26. Deliver Dodo and Brevo secrets to staging

Status: ready-for-agent

**What to build** — The staging API starts with validated Dodo and Brevo settings, and no secret reaches a browser or log.

**Blocked by** — [05 Grant access and credits from a verified payment](05-grant-access-and-credits.md), [17 Send an email when paid access ends](17-send-first-notice.md)

[Phase 7 · Catalog and settings](../spec.md#catalog-and-settings) · [Decisions](../decisions.md#configuration) Q3

- [ ] Add the keys, webhook secret, sender and provider budgets to the env parsers, staging inventory and secret sync.
- [ ] A budget above the process HTTP budget stops startup. A live Dodo key outside production, or a test key in production, stops startup.
- [ ] Without billing settings a hosted API starts, warns once, and shows billing as unavailable.
- [ ] The secret-leak checks cover the new names in logs, responses and bundles.

## Comments
