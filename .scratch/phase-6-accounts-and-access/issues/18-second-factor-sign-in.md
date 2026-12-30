# 18. Sign in with a second factor

Status: done

**What to build** — A staff member with an enrolled second factor completes it on Lectern's sign-in page.

**Blocked by** — [02 Resolve the account on every private request](02-resolve-principal.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Round 1](../decisions.md#round-1-decisions) Q4, Q10 · [Round 2](../decisions.md#round-2-decisions) Q25

- [x] Handle Clerk's second-factor step in the sign-in flows of `@acme/auth-browser` and the sign-in form for authenticator-app codes, including backup codes, with the existing focus, error and duplicate-submit rules.
- [x] Extend the Frontend API fake with the second-factor step, a wrong code and a used backup code, and test each one.
- [x] Document enrollment on Clerk's hosted account pages and offline storage of the backup codes next to the Phase 5 recovery codes in `docs/testing.md`. Customers are never asked to enroll.

## Comments

- Branch `t3/p6-18-second-factor-sign-in`: `@acme/auth-browser` returns a `second-factor` step from email-code and Google sign-in when Clerk reports `needs_second_factor` with an authenticator app. The sign-in form asks for the authenticator code, offers backup codes when enrolled, and shows new copy for each wrong code. The Frontend API fake adds `staffTester`, the second-factor route, a wrong code and a spent backup code. The server-side recency check stays in ticket 19. A built-stack Playwright spec for the staff path is still to write.
- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `packages/auth-browser/tests/lib/email-challenge.test.ts` and `packages/auth-browser/tests/lib/google-sign-in.test.ts`. The staff browser path is in `apps/web/src/staff-reverify.e2e.ts`.
