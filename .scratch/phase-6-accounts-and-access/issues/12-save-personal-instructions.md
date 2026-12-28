# 12. Save personal instructions

Status: ready-for-agent

**What to build** — A customer saves personal instructions for later deck generation.

**Blocked by** — [04 Save the app theme from workspace settings](04-save-app-theme.md)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Round 1](../decisions.md#round-1-decisions) Q8 · [Round 3](../decisions.md#round-3-decisions) Q36

- [ ] Store plain-text instructions within the personal instructions maximum, a runtime setting (2,000, bounded 200 to 10,000), and refuse longer input with a typed error naming the limit.
- [ ] Add the field to the preferences page with a live character count and accessible error.
- [ ] Test the bound, a saved change across reload, and that no log line or telemetry event contains the text. Phase 11 reads the instructions for new **Chats** only.

## Comments
