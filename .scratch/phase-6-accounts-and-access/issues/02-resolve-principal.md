# 02. Resolve the account on every private request

Status: done

**What to build** — Every private request knows its internal user and tenant, and the first verified sign-in creates the account.

**Blocked by** — [01 Provision an internal account for a verified identity](01-provision-accounts.md)

[Phase 6 · Accounts and identity mapping](../spec.md#accounts-and-identity-mapping) · [Round 1](../decisions.md#round-1-decisions) Q1

- [x] In `@acme/auth`, declare the account directory port (`resolve`, `provision`) and an opaque branded provider subject. `verify` returns a principal with `UserId`, `TenantId` and session expiry, or nothing. Keep Clerk identifiers inside the adapter and the port.
- [x] In `apps/api`, implement the port with `@acme/db`. Provision inside `POST /private/session/exchange` after Clerk verification and before minting. Put the principal in request context for private routes. `GET /private/session` stays a provider-only check and makes no database query.
- [x] Extend `tests/fakes/clerk.ts` with several users and sessions. Test that two users get separate tenants, that a repeated exchange reuses the account, that a refused or unknown session provisions nothing and gets the generic 401, and that no response or log line contains a provider subject.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/account-directory.test.ts`, `apps/api/src/secret-handling.test.ts` and `packages/auth/tests/lib/clerk.test.ts`.
