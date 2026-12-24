# 02. Prove Tenant isolation and database-issued IDs

Status: done

**What to build**

Build the tenant transaction boundary in `@acme/db` and prove it with a disposable versioned fixture.

**Blocked by**

[01. Run local Postgres migrations safely](01-local-postgres-migrations.md#01-run-local-postgres-migrations-safely)

**Spec coverage**

[Phase 3 stories 5, 6, 7, 8, 9, 10](../spec.md#user-stories)

## Acceptance criteria

- [x] Use a versioned fixture migrated into real Postgres through the same migration workflow. Insert without an ID as the limited role and parse the returned UUIDv7 using the matching shared ID schema.
- [x] Prove the limited application role can read and write records for its Tenant. Prove missing context and another Tenant cannot read, insert, update or delete those records.
- [x] Reject cross-Tenant references through foreign keys, and prove the application role cannot change schema or bypass policy. Apply ENABLE and FORCE RLS and the policy in the same migration as the fixture table.
- [x] Reuse a pooled connection after commit and rollback. Assert the next transaction inherits no Tenant context.

## Comments

Verified on Docker Postgres 18 (`slides-postgres-18`) as `slides_app` (`rolbypassrls = false`) via `APP_PROFILE=local pnpm db:verify:pg` (4/4 passed) and PGlite unit tests (`packages/db/tests/lib/database.test.ts`). Also confirmed `FORCE ROW LEVEL SECURITY` enforces policy even on table owner `slides_migrator` during fixture seeding.
