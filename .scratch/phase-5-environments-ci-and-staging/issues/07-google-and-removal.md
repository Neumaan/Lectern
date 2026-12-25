# 07. Sign in with Google and revoke tester access

Status: ready-for-agent

**What to build** — Approved testers can use Google and operators can end access for either sign-in method.

**Blocked by** — [06 Sign in approved testers with email codes](06-email-sign-in.md)

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md)

- [x] Test approved, unapproved, cancelled and failed Google callbacks through the provider adapter. Prevent internal destination disclosure and always land on /app on success.
- [x] Remove an active tester and replay existing email and Google sessions. Verify protected browser navigation, private API access and re-registration fail until reapproval.
- [x] Test provider unavailability without granting access. Document operator removal, revocation and reapproval with no exposed provider identifiers.

## Comments

The offline built stack exercises the real Clerk browser SDK against the approved fixture. The adapter starts Google sign-in with a fixed workspace callback, completes the returned Google attempt only, and reuses the email session handoff. Tests cover success, refusal, cancellation, provider failures, injected return destinations, and replays of both methods' workspace sessions after removal. The server provider tests cover a fresh session lookup and a fresh session after reapproval.

All 37 built-stack Playwright tests passed. The browser adapter applies a five-second deadline per Clerk Frontend API request through the pinned SDK's request hook. The existing lazy-loaded Clerk chunk still emits Vite's size warning.

The [tester removal procedure](../../../docs/testing.md#remove-or-reapprove-a-tester) uses Clerk bans to end live sessions and prevent further sign-in. [Ticket 15](15-live-proof.md) owns verification of the real Google callback, consent cancellation and removal with live staging identities.
