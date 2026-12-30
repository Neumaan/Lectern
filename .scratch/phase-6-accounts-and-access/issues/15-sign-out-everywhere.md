# 15. Sign out of all devices

Status: done

**What to build** — Customers sign out of all their devices from `/app/settings/security`.

**Blocked by** — [08 Expire and end workspace sessions](08-expire-and-sign-out.md)

[Phase 6 · Sessions and expiry](../spec.md#sessions-and-expiry) · [Round 2](../decisions.md#round-2-decisions) Q30

- [x] One action revokes every Clerk session of the user and clears the current cookie. No session list is shown.
- [x] Replays of the cookies from two other sessions fail afterwards.
- [x] Label the action and its result from published copy.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/request-policy-sessions.test.ts` and `apps/web/sign-in-session.test.ts`.
