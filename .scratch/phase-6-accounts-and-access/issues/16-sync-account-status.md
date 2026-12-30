# 16. Disable and restore accounts from Clerk webhooks

Status: done

**What to build** — Clerk webhooks disable and restore accounts, and a disabled owner's share grants resolve to unavailable.

**Blocked by** — [01 Provision an internal account for a verified identity](01-provision-accounts.md), [17 Grant staff permissions to verified accounts](17-grant-staff-permissions.md)

[Phase 6 · Accounts and identity mapping](../spec.md#accounts-and-identity-mapping) · [Round 1](../decisions.md#round-1-decisions) Q1, Q16 · [Round 2](../decisions.md#round-2-decisions) Q28

- [x] Add the Clerk webhook signing secret to the API env module and the secret sync.
- [x] `POST /webhooks/clerk` verifies the Svix signature with WebCrypto and stores the event in the **Operations tenant**'s `app.webhook_events`. It handles only `user.updated` and `user.deleted`. A replay is ignored, and a bad signature changes nothing.
- [x] A ban or deletion sets the account to `disabled`, and an unban restores `active`.
- [x] `@acme/authz` takes the owner's account status and denies guest access to a disabled owner's artifacts with the unavailable result.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/clerk-webhook-routes.test.ts`, `packages/auth/tests/lib/clerk-webhook.test.ts` and `packages/authz/tests/index.test.ts`.
