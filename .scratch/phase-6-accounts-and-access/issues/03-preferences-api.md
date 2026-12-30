# 03. Read and update preferences through the private API

Status: done

**What to build** — An account reads and changes its own saved preferences through private oRPC procedures in its tenant context.

**Blocked by** — [02 Resolve the account on every private request](02-resolve-principal.md)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Round 1](../decisions.md#round-1-decisions) Q8

- [x] Add `app.account_preferences` keyed by tenant and user, with row-level security, a `theme` column limited to `light`, `dark` and `system` and defaulting to `system`. A read with no row returns the defaults without writing.
- [x] Add `account.preferences.get` and `account.preferences.update` to `@acme/api-contract` under `/private/rpc/*`. Neither takes a user or tenant ID. The update validates a partial input with Zod, rejects unknown keys and returns the stored result. Update the OpenAPI baseline.
- [x] Make the API refuse `/private/rpc/*` requests that carry a browser `Origin`, as the exchange already does. Run every query through `withTenant(principal.tenantId, …)`.
- [x] Prove over HTTP with fake sessions that account A reads and writes only its own record. Prove under the application role on Postgres 18 that A's tenant context cannot read or change B's row. A missing session gets the generic 401.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `apps/api/src/account-preferences.test.ts`, `packages/db/tests/lib/account-preferences.test.ts` and `tooling/db/accounts.evidence.e2e.ts` on Postgres 18.
