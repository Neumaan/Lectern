# 18. Sign in with a second factor

Status: ready-for-agent

**What to build** — A staff member with an enrolled second factor completes it on Lectern's sign-in page.

**Blocked by** — [02 Resolve the account on every private request](02-resolve-principal.md)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Round 1](../decisions.md#round-1-decisions) Q4, Q10 · [Round 2](../decisions.md#round-2-decisions) Q25

- [ ] Handle Clerk's second-factor step in the sign-in flows of `@acme/auth-browser` and the sign-in form for authenticator-app codes, including backup codes, with the existing focus, error and duplicate-submit rules.
- [ ] Extend the Frontend API fake with the second-factor step, a wrong code and a used backup code, and test each one.
- [ ] Document enrollment on Clerk's hosted account pages and offline storage of the backup codes next to the Phase 5 recovery codes in `docs/testing.md`. Customers are never asked to enroll.

## Comments
