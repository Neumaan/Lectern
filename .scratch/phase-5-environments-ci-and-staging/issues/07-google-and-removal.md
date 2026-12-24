# 07. Sign in with Google and revoke tester access

Status: ready-for-agent

**What to build** — Approved testers can use Google and operators can end access for either sign-in method.

**Blocked by** — [06 Sign in approved testers with email codes](06-email-sign-in.md)

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md)

- [ ] Test approved, unapproved, cancelled and failed Google callbacks through the provider adapter. Prevent internal destination disclosure and always land on /app on success.
- [ ] Remove an active tester and replay existing email and Google sessions. Verify protected browser navigation, private API access and re-registration fail until reapproval.
- [ ] Test provider unavailability without granting access. Document operator removal, revocation and reapproval with no exposed provider identifiers.

## Comments
