# 25. Verify customer accounts on staging

Status: ready-for-human

**What to build** — The release owner shows that real Clerk identities create, sign in to, recover and end accounts on staging.

**Blocked by** — [06 Sign up with Google](06-google-sign-up.md), [08 Expire and end workspace sessions](08-expire-and-sign-out.md), [09 Recover access to an account](09-recover-access.md), [Phase 5 ticket 15](../../phase-5-environments-ci-and-staging/issues/15-live-proof.md)

[Phase 6 · Testing Decisions](../spec.md#testing-decisions) · [Decisions](../decisions.md)

- [ ] **Needs live accounts.** On the dedicated staging Clerk instance, sign up and sign in with an email code and with Google as approved testers, and confirm that both methods open one account and that provisioning ran once on Neon.
- [ ] Confirm that an unapproved address and an unapproved Google account are refused with no account created. If OQ-7 chose invitations, complete one invited sign-up.
- [ ] Sign out, then replay the old cookie. Let a session pass its lifetime, or shorten it on a disposable deployment, and confirm that private procedures answer 401. Exercise the agreed recovery path.
- [ ] Record dates and outcomes only, with no provider identifiers, tokens or addresses.

## Comments
