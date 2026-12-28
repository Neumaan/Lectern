# 14. Sign in with a second factor

Status: needs-info

**What to build** — A staff member with an enrolled second factor completes it on Lectern's sign-in page.

**Blocked by** — [02 Resolve the account on every private request](02-resolve-principal.md)

**Waiting on** — [OQ-2 Staff second-factor method](../decisions.md#oq-2-staff-second-factor-method)

[Phase 6 · Staff identity and stronger authentication](../spec.md#staff-identity-and-stronger-authentication) · [Decisions](../decisions.md)

- [ ] Handle Clerk's second-factor step in the sign-in flows of `@acme/auth-browser` and the sign-in form with the agreed method, including backup codes, with the existing focus, error and duplicate-submit rules.
- [ ] Extend the Frontend API fake with the second-factor step, a wrong code and a used backup code, and test each one.
- [ ] Document enrollment for staff in `docs/testing.md`, following the agreed method.

## Comments
