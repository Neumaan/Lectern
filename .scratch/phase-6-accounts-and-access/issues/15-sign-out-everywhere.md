# 15. Sign out of all devices

Status: ready-for-agent

**What to build** — Customers sign out of all their devices from `/app/settings/security`.

**Blocked by** — [08 Expire and end workspace sessions](08-expire-and-sign-out.md)

[Phase 6 · Sessions and expiry](../spec.md#sessions-and-expiry) · [Round 2](../decisions.md#round-2-decisions) Q30

- [ ] One action revokes every Clerk session of the user and clears the current cookie. No session list is shown.
- [ ] Replays of the cookies from two other sessions fail afterwards.
- [ ] Label the action and its result from published copy.

## Comments
