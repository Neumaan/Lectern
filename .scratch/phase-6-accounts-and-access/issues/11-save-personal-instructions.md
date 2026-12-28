# 11. Save personal instructions

Status: needs-info

**What to build** — A customer saves personal instructions for later deck generation.

**Blocked by** — [04 Save the app theme from workspace settings](04-save-app-theme.md)

**Waiting on** — [OQ-8 Preference fields and bounds](../decisions.md#oq-8-preference-fields-and-bounds)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Decisions](../decisions.md)

- [ ] Store plain-text instructions within the agreed bound, which is a configured limit, and refuse longer input with a typed error naming the limit.
- [ ] Add the field to the preferences page with a live character count and accessible error.
- [ ] Test the bound, a saved change across reload, and that no log line or telemetry event contains the text.

## Comments
