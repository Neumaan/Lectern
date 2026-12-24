# 06. Sign in approved testers with email codes

Status: ready-for-agent

**What to build** — A tester can complete a custom Lectern email challenge and refresh the workspace.

**Blocked by** — [05 Guard workspace navigation and private requests](05-workspace-access.md)

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md)

- [ ] Exercise pending, rejected, expired, resend and successful code states with deterministic provider fixtures. Verify keyboard focus, accessible errors and duplicate-submit prevention.
- [ ] Reject unapproved registration and ignore supplied return destinations. Successful sign-in always lands on /app, including after an unknown private path.
- [ ] Verify the session survives refresh and the built browser loads the typed projection. Document manual testing with a separate local development instance.

## Comments
