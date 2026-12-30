# 01. Provision an internal account for a verified identity

Status: done

**What to build** — A verified provider identity maps to exactly one internal user and one personal tenant owned by that user.

**Blocked by** — None — can start immediately

[Phase 6 · Accounts and identity mapping](../spec.md#accounts-and-identity-mapping) · [Round 1](../decisions.md#round-1-decisions) Q1 · [Round 2](../decisions.md#round-2-decisions) Q24

- [x] Add one additive migration for `app.users`, `app.tenants` and `app.identity_links` with `uuidv7()` keys, `NOT NULL`, foreign keys, `CHECK` constraints and a unique `owner_user_id`. Enable and force row-level security on the tenant tables. Squawk passes.
- [x] Give the account an `active` or `disabled` status and the accepted terms and privacy version and time. Record the current version from published settings when they define one, and nothing otherwise. Add the optional runtime key to `@acme/config`.
- [x] Add the resolve and provision database functions. The application role cannot select `app.identity_links` directly and can call only these functions. Document the function ownership and policy wiring in the migration.
- [x] Expose `resolveAccount` and `provisionAccount` from `@acme/db`, returning branded `UserId` and `TenantId` values. Provisioning is idempotent: a repeated or concurrent call for one subject returns the same pair.
- [x] Prove it on PGlite and Postgres 18 under the application role: concurrent first provisioning (fast-check) yields one user, tenant and link; one tenant cannot read another tenant's rows; the mapping table refuses direct reads.

## Comments

- 2026-12-28: Built on `t3/p6-01-provision-accounts`. `resolveAccount` and `provisionAccount` take a `DatabasePool` because they run before a tenant context exists. Verified by `packages/db/tests/lib/accounts.test.ts` (PGlite, application role, fast-check) and `tooling/db/accounts.evidence.e2e.ts` in `pnpm db:verify:pg` on Postgres 18; the concurrency property fails without the advisory lock. `pnpm db:squawk` reports 0 issues. Ticket 02 wires the session exchange.
- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the entry above.
