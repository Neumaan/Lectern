# 14. Change the sign-in email after a recent sign-in

Status: done

**What to build** — Customers change their sign-in email from the profile page after a recent sign-in.

**Blocked by** — [13 Show and edit the profile](13-show-and-edit-profile.md)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Round 1](../decisions.md#round-1-decisions) Q7 · [Round 2](../decisions.md#round-2-decisions) Q19

- [x] Add `emailChangeSignInWindowSeconds` (600, bounded 300 to 3,600) to `@acme/config`.
- [x] Outside the window, measured from the first-factor verification age, the change is refused and the page asks the customer to sign in again.
- [x] Inside it, Clerk adds the new address, verifies it with a code, makes it primary and removes the old one. The internal user ID is unchanged.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/account-profile.test.ts` and `packages/auth/tests/lib/clerk-email-change.test.ts`.
