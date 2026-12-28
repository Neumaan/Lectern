# 12. Show and edit the profile

Status: needs-info

**What to build** — A customer sees their verified address and linked methods and edits their display name.

**Blocked by** — [04 Save the app theme from workspace settings](04-save-app-theme.md)

**Waiting on** — [OQ-9 Profile fields](../decisions.md#oq-9-profile-fields)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Decisions](../decisions.md)

- [ ] Add the agreed profile fields. Under the recommended default, store the display name in Lectern and read the address and methods through `@acme/auth` without storing provider data in domain tables.
- [ ] Add the proposed `/app/settings/profile` route with `@acme/ui` controls and published copy.
- [ ] Test validation, a saved change across reload, and that the response carries no provider identifier.

## Comments
