# 10. Recover access with the other sign-in method

Status: done

**What to build** — A customer who loses one way in can still reach their account, by signing in with the other method on the same verified address.

**Blocked by** — [06 Sign up with Google](06-google-sign-up.md)

[Phase 6 · Sign-up, sign-in, verification and recovery](../spec.md#sign-up-sign-in-verification-and-recovery) · [Round 1](../decisions.md#round-1-decisions) Q3

- [x] Sign-in explains in published copy that the other method works on the same verified address, and that a lost address cannot be recovered in V1.
- [x] Add a built-stack Playwright test: sign up with Google, then sign in with an email code to the same address and open the same account.
- [x] Test that recovery never creates a second account, never reveals whether an address is known and always lands on `/app`.
- [x] Record in `docs/testing.md` that support does not move an account to a new address in V1.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the Google sign-up and email recovery test in `apps/web/src/sign-in-google.e2e.ts`, and the support rule in `docs/testing.md`.
