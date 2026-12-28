# 10. Save deck language and regional formatting

Status: needs-info

**What to build** — A customer saves a default deck language and regional formatting that later deck creation reads.

**Blocked by** — [04 Save the app theme from workspace settings](04-save-app-theme.md)

**Waiting on** — [OQ-8 Preference fields and bounds](../decisions.md#oq-8-preference-fields-and-bounds)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Decisions](../decisions.md)

- [ ] Add the agreed fields to `app.account_preferences` with `CHECK` constraints, and validate allowed values from configuration in the procedures.
- [ ] Add the controls to `/app/settings/preferences`. Show dates and numbers in the chosen format in the workspace.
- [ ] Test the defaults, a saved change across reload, and the rejection of a value outside the configured list.

## Comments
