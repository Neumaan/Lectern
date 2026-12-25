# 06. Sign in approved testers with email codes

Status: ready-for-agent

**What to build** — A tester can complete a custom Lectern email challenge and refresh the workspace.

**Blocked by** — [05 Guard workspace navigation and private requests](05-workspace-access.md)

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md)

- [x] Exercise pending, rejected, expired, resend and successful code states with deterministic provider fixtures. Verify keyboard focus, accessible errors and duplicate-submit prevention.
- [x] Reject unapproved registration and ignore supplied return destinations. Successful sign-in always lands on /app, including after an unknown private path.
- [x] Verify the session survives refresh and the built browser loads the typed projection. Document manual testing with a separate local development instance.

## Comments

The owner chose Clerk's browser client for the email challenge (approved exact version `@clerk/clerk-js@6.50.6`). It loads only on `/sign-in` from the `no-rhc` build with telemetry off, through the new `@acme/auth-browser` package. The boundary rules classify `@acme/auth` as Node-only and allow only root entries, so the browser half of authentication needs its own package. `@acme/auth` keeps session verification and the token exchange. Clerk identifiers stay inside the adapter, which returns only delivery and verification outcomes. The page never calls Clerk's sign-up API and ignores every query parameter.

After a code verifies, the page hands Clerk's 60-second browser token to the workspace server at `POST /sign-in/session`. The server accepts only same-origin requests and calls `POST /private/session/exchange` on the API. The API checks the token's issuer, authorized party and active session, then mints an 8-hour session token through Clerk's Backend API. The exchange refuses requests that carry a browser origin and tokens it already minted. The workspace server stores the token in the host-only `HttpOnly` `lectern_session` cookie and clears Clerk's script-readable `__session*` cookies. Every private request still checks the Clerk session status, so revoking a session ends access before the token expires.

Clerk's `exactOptionalPropertyTypes` declaration errors are handled the same way as ticket 05. The `@clerk/clerk-js` entry declaration now uses the shared `HeadlessBrowserClerkConstructor` interface, and the `@clerk/shared` patch also covers the `.d.mts` copies that the web project resolves. Install scripts for `core-js` and `browser-tabs-lock` print banners only and are denied in `allowBuilds`.

Verification on the built local stack, with no Clerk credentials. `apps/web/src/sign-in.e2e.ts` drives the real Clerk browser client against the offline Frontend API fixture. It covers the incorrect, expired, resent and successful code states with keyboard focus and accessible errors, plus a refused unapproved address, a provider failure and a duplicate submission that starts one challenge. A supplied `redirect_url` or `returnTo` still lands on `/app`, the typed bootstrap projection loads, refresh keeps the session, and the session cookie stays off the public, guest and API hosts. `apps/web/sign-in-session.e2e.ts` covers the handoff's origin, method and token checks. All 14 web browser tests passed. Manual testing with a separate local development instance is documented in [Manual local sign-in](../../../docs/testing.md#manual-local-sign-in).

Final verification passed `pnpm check` with 626 Vitest tests and seven policy tests, `pnpm knip`, `pnpm dup`, `pnpm deps:check`, and all 30 built-stack Playwright tests. Vite reported a size warning for the lazy-loaded Clerk chunk on the sign-in page.

Real Clerk email delivery, approved-tester restrictions and token minting await staging verification in tickets 12 and 15. The workspace Lighthouse budget covers `/app`.
