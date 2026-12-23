# 01. Run local Postgres migrations safely

Status: done

**What to build**

Give contributors a repeatable local database workflow and operators an explicit migration command.

**Blocked by**

None.

**Spec coverage**

[Phase 3 stories 1, 2, 3, 4](../spec.md#user-stories)

## Acceptance criteria

- [x] Start Postgres 18 in Docker from validated development settings. Document startup, migration, and reset. Prove the reset rejects a target outside the development or test database.
- [x] Use separate migration and application credentials. Run migrations explicitly through the shared database workflow.
- [x] Apply reviewed additive migrations to an empty database. Reapply with no pending work and prove an existing test row survives.
- [x] Exercise the separate concurrent-index migration path and verify migration SQL with Squawk.

## Comments

Verified on Docker Postgres 18 (`slides-postgres-18`) at base `b9504fb`: `pnpm db:squawk` (0 issues in 3 files), `APP_PROFILE=local pnpm db:verify:pg` (4/4 passed including row survival after rerun and concurrent index creation outside a transaction block), and `packages/db/tests/lib/{migrate,reset}.test.ts` (including query-param reset bypass and `current_database()` verification). See `docs/03-spec/testing.md#phase-3-database-and-storage`.
