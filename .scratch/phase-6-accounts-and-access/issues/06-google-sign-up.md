# 06. Sign up with Google

Status: done

**What to build** — A visitor creates an account with Google, and Google and email sign-in on the same verified address open one account.

**Blocked by** — [05 Sign up with an email code](05-email-sign-up.md)

[Phase 6 · Sign-up, sign-in, verification and recovery](../spec.md#sign-up-sign-in-verification-and-recovery) · [Round 1](../decisions.md#round-1-decisions) Q2

- [x] Complete Clerk's transfer from a Google sign-in attempt to a sign-up on the existing `/sign-in/google` return path. Add no new callback.
- [x] Extend the Frontend API fake with the transfer step. Test success, refusal, cancellation, provider failure and an injected return destination, each with the expected landing and no provisioning on failure.
- [x] Test that an email sign-up followed by Google sign-in with the same address resolves to the same internal user in the fake. Record in Comments that live linking is verified in ticket 30.

## Comments

The offline Clerk fixture verifies that email sign-up and Google sign-in on the same verified address return the same Clerk identity. After [ticket 02](02-resolve-principal.md) lands, exchange sessions from both methods through `POST /private/session/exchange` and assert the same internal user and personal Tenant, with one account provisioned. [Ticket 30](30-verify-customer-accounts.md) verifies live linking on staging.

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/web/src/sign-in-google.e2e.ts` and `packages/auth-browser/tests/lib/google-sign-in.test.ts`. The last box stays open: the tests cover Google sign-up followed by email, not email sign-up followed by Google.
- 2026-12-30: Closed the last box. `apps/api/src/account-directory.test.ts` signs up by email, signs in with Google on the same address, and gets one internal user and personal Tenant. `apps/web/src/sign-in-google.e2e.ts` runs the same steps in a browser.
