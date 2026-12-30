# 07. Accept a sign-up invitation

Status: done

**What to build** — An invited tester completes sign-up from a Clerk invitation link on staging.

**Blocked by** — [05 Sign up with an email code](05-email-sign-up.md)

[Phase 6 · Sign-up, sign-in, verification and recovery](../spec.md#sign-up-sign-in-verification-and-recovery) · [Round 2](../decisions.md#round-2-decisions) Q22

- [x] Accept Clerk's invitation ticket (`__clerk_ticket`) on `/sign-up` as the only query parameter the page reads, and complete sign-up with it. Every other parameter is still ignored.
- [x] Extend the fake with a valid, used and expired invitation ticket. Test each one, and test that a ticket on `/sign-in` or any other route is ignored.
- [x] Document the owner's invitation procedure next to the tester procedure in `docs/testing.md`.

## Comments

- Offline tests exercise Clerk's browser SDK against the Frontend API fixture. The live staging rehearsal is part of [ticket 30](30-verify-customer-accounts.md).
- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `packages/auth-browser/tests/lib/invitation-sign-up.test.ts`. The live rehearsal stays in ticket 30.
