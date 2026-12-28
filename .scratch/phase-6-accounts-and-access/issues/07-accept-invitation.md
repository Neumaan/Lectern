# 07. Accept a sign-up invitation

Status: needs-info

**What to build** — An invited tester completes sign-up from a Clerk invitation link on staging.

**Blocked by** — [05 Sign up with an email code](05-email-sign-up.md)

**Waiting on** — [OQ-7 Sign-up in staging](../decisions.md#oq-7-sign-up-in-staging)

[Phase 6 · Sign-up, sign-in, verification and recovery](../spec.md#sign-up-sign-in-verification-and-recovery) · [Decisions](../decisions.md)

- [ ] Accept Clerk's invitation ticket on `/sign-up` as the only query parameter the page reads, and complete sign-up with it. Every other parameter is still ignored.
- [ ] Extend the fake with a valid, used and expired invitation ticket. Test each one, and test that a ticket on `/sign-in` or any other route is ignored.
- [ ] Document the owner's invitation procedure next to the tester procedure in `docs/testing.md`.

## Comments
