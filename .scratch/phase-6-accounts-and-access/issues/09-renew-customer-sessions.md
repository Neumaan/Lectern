# 09. Renew customer sessions up to the maximum age

Status: ready-for-agent

**What to build** — Customer sessions renew silently up to the maximum age, and staff sessions never renew.

**Blocked by** — [08 Expire and end workspace sessions](08-expire-and-sign-out.md), [17 Grant staff permissions to verified accounts](17-grant-staff-permissions.md)

[Phase 6 · Sessions and expiry](../spec.md#sessions-and-expiry) · [Round 1](../decisions.md#round-1-decisions) Q5 · [Round 2](../decisions.md#round-2-decisions) Q18 · [Round 3](../decisions.md#round-3-decisions) Q37

- [ ] Add `customerSessionMaxAgeSeconds` and `staffWorkspaceSessionLifetimeSeconds` to `@acme/config` with their defaults, bounds and env names.
- [ ] `POST /private/session/renew` mints a new token only when the Clerk session is active, the user holds no **Staff permission**, and the Clerk session is younger than the maximum age. It accepts a past `exp` only on this route.
- [ ] The workspace renews when less than half the lifetime remains or after an expired-token 401. The cookie's `Max-Age` is the remaining maximum age for customers and the staff lifetime for staff.
- [ ] Prove renewal, refusal at the maximum age and no renewal for staff with a fixed clock.

## Comments
