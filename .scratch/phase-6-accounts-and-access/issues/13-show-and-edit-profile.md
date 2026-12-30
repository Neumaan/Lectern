# 13. Show and edit the profile

Status: done

**What to build** — A customer sees their verified address and linked methods and edits their display name.

**Blocked by** — [04 Save the app theme from workspace settings](04-save-app-theme.md)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Round 1](../decisions.md#round-1-decisions) Q7 · [Round 3](../decisions.md#round-3-decisions) Q36

- [x] Store the display name in Lectern within the runtime length bound (1 to 80, maximum bounded 1 to 200), seeded from the Google name at provisioning where available. Show the Google avatar where available, with no upload, and allow only its host for images in the workspace content security policy. Read the address and linked methods through `@acme/auth` without storing provider data in domain tables.
- [x] Add the V1 `/app/settings/profile` route with `@acme/ui` controls and published copy.
- [x] Test validation, a saved change across reload, and that the response carries no provider identifier.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/web/src/profile-page.e2e.ts`, `apps/api/src/account-profile.test.ts` and `packages/auth/tests/lib/clerk-profile.test.ts`.
