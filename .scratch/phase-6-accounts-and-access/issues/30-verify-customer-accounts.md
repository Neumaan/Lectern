# 30. Verify customer accounts on staging

Status: ready-for-human

**What to build** — The release owner shows that real Clerk identities create, sign in to, recover and end accounts on staging.

**Blocked by** — [06 Sign up with Google](06-google-sign-up.md), [07 Accept a sign-up invitation](07-accept-invitation.md), [09 Renew customer sessions up to the maximum age](09-renew-customer-sessions.md), [10 Recover access with the other sign-in method](10-recover-access.md), [14 Change the sign-in email after a recent sign-in](14-change-sign-in-email.md), [15 Sign out of all devices](15-sign-out-everywhere.md), [16 Disable and restore accounts from Clerk webhooks](16-sync-account-status.md), [Phase 5 ticket 15](../../phase-5-environments-ci-and-staging/issues/15-live-proof.md)

[Phase 6 · Testing Decisions](../spec.md#testing-decisions) · [Round 1](../decisions.md#round-1-decisions) Q2, Q3 · [Round 2](../decisions.md#round-2-decisions) Q19, Q22, Q30

- [ ] **Needs live accounts.** On the dedicated staging Clerk instance, sign up and sign in with an email code and with Google as approved testers, and confirm that both methods open one account and that provisioning ran once on Neon.
- [ ] Confirm that an unapproved address and an unapproved Google account are refused with no account created. Complete one sign-up from a Clerk invitation link.
- [ ] Sign out, then replay the old cookie. Let a session pass its lifetime, or shorten it on a disposable deployment, and confirm that private procedures answer 401. Recover a Google account with an email code.
- [ ] Confirm a customer session renews and a staff session does not. Change the email inside and outside the sign-in window, and sign out of all devices. Ban and unban a tester, and confirm the webhook disables and restores the account.
- [ ] Record dates and outcomes only, with no provider identifiers, tokens or addresses.

## Comments
