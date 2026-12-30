# 05. Sign up with an email code

Status: done

**What to build** — A visitor creates an account with an email code on Lectern's own `/sign-up` page and lands on `/app`.

**Blocked by** — [02 Resolve the account on every private request](02-resolve-principal.md)

[Phase 6 · Sign-up, sign-in, verification and recovery](../spec.md#sign-up-sign-in-verification-and-recovery) · [Round 1](../decisions.md#round-1-decisions) Q2 · [Round 2](../decisions.md#round-2-decisions) Q24

- [x] Add the public `/sign-up` route and an email sign-up flow in `@acme/auth-browser` with Clerk's sign-up API. Reuse the `/sign-in` controls, states, focus handling and duplicate-submit prevention. Ignore every query parameter. A signed-in visitor goes to `/app`.
- [x] Extend the approved Frontend API fake in `tests/fakes/clerk-frontend-api.ts` with sign-up attempts and a restricted-registration refusal. Review the fake change in the PR.
- [x] Test the pending, invalid, expired, resent and successful code states, the refused registration with one generic message, a provider failure and a supplied return URL that still lands on `/app`. Assert that provisioning ran once and that a later sign-in opens the same account.
- [x] On `/sign-in`, an unknown address offers the sign-up path without saying whether the address exists. Add the new copy keys to the sign-in copy settings.
- [x] Show the terms and privacy notice from published copy on `/sign-up` before the visitor continues.

## Comments

- Branch `t3/p6-05-email-sign-up`: `/sign-up` reuses the sign-in document and form, and the fake lets `new@lectern.test` register on its restricted instance. Box 3 is open: provisioning once and the same account on a later sign-in need ticket 02's exchange.
- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/web/src/sign-in.e2e.ts`, `packages/auth-browser/tests/lib/email-sign-up.test.ts` and `apps/api/src/account-directory.test.ts`.
