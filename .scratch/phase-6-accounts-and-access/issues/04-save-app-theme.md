# 04. Save the app theme from workspace settings

Status: done

**What to build** — A customer chooses light, dark or system on the preferences page, and the choice survives reload, new browsers and first paint.

**Blocked by** — [03 Read and update preferences through the private API](03-preferences-api.md)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Round 1](../decisions.md#round-1-decisions) Q8

- [x] Forward same-origin `POST /private/rpc/*` from the workspace host (Vite servers and Worker) to the API, sending `lectern_session` as the bearer credential. Apply the `Origin` and `Sec-Fetch-Site` checks from the sign-in handoff. Never expose the cookie to scripts.
- [x] Add the protected `/app/settings/preferences` route with `@acme/ui` controls, saved and failed states, and published copy for every label. Keep the input on a failed save.
- [x] Mirror the saved theme to a cookie and set `data-theme` from a blocking inline script before first paint, as the design spec requires. Fall back to `system` when the cookie is missing.
- [x] Add built-stack Playwright tests: save a theme, reload, open a fresh context for the same account, and assert the first paint and the stored value. A cross-site request to the forwarder gets 401 and reaches no procedure.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/web/src/preferences.e2e.ts`, `apps/web/theme-script.test.ts` and `apps/web/private-rpc.test.ts`.
