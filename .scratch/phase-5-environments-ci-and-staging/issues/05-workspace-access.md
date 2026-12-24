# 05. Guard workspace navigation and private requests

Status: ready-for-agent

**What to build** — An approved session opens the workspace while other visitors cannot infer private destinations.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md)

- [x] Use the shared auth adapter and approved offline Clerk fake. Prove local and CI flows need no provider secret and hosted environments reject the fake.
- [x] Test initial navigation and refresh for known and unknown private paths before client scripts execute. Signed-out requests redirect only to /sign-in. Authenticated forbidden and missing pages share one generic 404.
- [x] Exercise the actual private request boundary with valid, missing and invalid sessions. Verify generic 401 or indistinguishable 404 responses as applicable. Keep public bootstrap accessible, enforce exact origins and isolate host cookies.

## Comments

The built local stack uses `http://workspace.localhost:5173` for the workspace so its host cookie stays separate from the public site, API and guest viewer. The workspace checks the session through the Fastify private request interface before serving its HTML. The offline Clerk fake is injected only by the browser test setup. The browser suite passed 26 checks with `APP_ENVIRONMENT=ci` using the built loopback stack and no Clerk credentials. Staging and production reject `AUTH_MODE=fake` and cannot start the offline browser fixture.

To select the Clerk adapter, set `AUTH_MODE=clerk` and configure `CLERK_ISSUER`, `CLERK_JWT_KEY` and `CLERK_SECRET_KEY` on the API. The adapter verifies the token and checks the session's active status. It returns only an access decision to the workspace. The approved SDK version is `@clerk/backend@3.41.0`; the patch to its shared dependency corrects declarations for the server-only installation.

Email sign-in, Google sign-in and tester removal are covered by tickets 06–07. The workspace Worker deployment and real staging session verification are covered by tickets 14–15.

The authenticated Lighthouse run reached `/app`. Its median total blocking time was 204 ms against the 200 ms budget. Representative language, help keyboard-navigation and screenshot failures in the broader UI suite also reproduced at the pre-ticket revision `c62b5dc`.
