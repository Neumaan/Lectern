# 09. Recover access to an account

Status: needs-info

**What to build** — A customer who loses one way in can still reach their account, as the agreed recovery flow describes.

**Blocked by** — [06 Sign up with Google](06-google-sign-up.md)

**Waiting on** — [OQ-5 Account recovery](../decisions.md#oq-5-account-recovery)

[Phase 6 · Sign-up, sign-in, verification and recovery](../spec.md#sign-up-sign-in-verification-and-recovery) · [Decisions](../decisions.md)

- [ ] Implement the agreed recovery flow. Under the recommended default, sign-in explains that the other method works on the same verified address, and links to a help article for the lost-address case.
- [ ] Test that recovery never creates a second account, never reveals whether an address is known and always lands on `/app`.
- [ ] Write the support procedure for a lost address in `docs/testing.md`, recording only date and outcome.

## Comments
