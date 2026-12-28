# 08. Expire and end workspace sessions

Status: ready-for-agent

**What to build** — An expired, revoked or signed-out session reads nothing private, and the workspace tells the customer to sign in again.

**Blocked by** — [04 Save the app theme from workspace settings](04-save-app-theme.md)

[Phase 6 · Sessions and expiry](../spec.md#sessions-and-expiry) · [Round 1](../decisions.md#round-1-decisions) Q6

- [ ] In `@acme/auth`, check the token's `exp` against an injected clock in addition to the SDK. Extend `tests/fakes/clerk.ts` with `exp`, `iat`, session revocation and a fixed clock.
- [ ] Add same-origin `POST /sign-out` on the workspace host. It calls a server-to-server revoke through `@acme/auth`, clears `lectern_session` and redirects to `/sign-in`. The guard clears a cookie that the API rejected.
- [ ] When a private procedure answers 401, show the session-expired state with a single "sign in again" action to `/sign-in`, using published copy. Keep nothing private in browser storage.
- [ ] Test with a fixed clock past expiry that navigation redirects and private procedures answer 401 before any query. Test that a replay of the old cookie after sign-out fails, in Vitest and in built-stack Playwright.

## Comments
