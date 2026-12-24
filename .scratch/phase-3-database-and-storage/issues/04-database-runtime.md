# 04. Keep database lifecycle independent of liveness

Status: done

**What to build**

Wire validated connection settings, failure handling, and pool teardown around the existing database-free application entry points.

**Blocked by**

[01. Run local Postgres migrations safely](01-local-postgres-migrations.md#01-run-local-postgres-migrations-safely) · [02. Prove Tenant isolation and database-issued IDs](02-tenant-boundary.md#02-prove-tenant-isolation-and-database-issued-ids)

**Spec coverage**

[Phase 3 stories 12, 13, 14](../spec.md#user-stories)

## Acceptance criteria

- [x] Validate local database settings and prove invalid inputs produce safe errors without revealing credentials.
- [x] Use bounded connect and idle timeouts. Limit the approved transient suspend retry to safe operations and route unknown write outcomes to reconciliation before replay.
- [x] Exercise database failure through the explicit readiness or test seam. Verify the existing workspace bootstrap and /healthz still work with Postgres absent, and verify pool closure through its owning lifecycle.

## Comments

Verified in `apps/api/src/env.test.ts` (production API boots without `MIGRATION_DATABASE_URL`), `apps/api/src/database-lifecycle.test.ts` (real `createDatabase` against unreachable `127.0.0.1:1` keeps `/healthz` and `/rpc/workspace/bootstrap` returning `200` while `/readyz` returns `503`), and `packages/db/tests/lib/database.test.ts` (single transient suspend retry including `57P03`, `UnknownCommitOutcomeFailure` on ambiguous execute/`COMMIT`, and client destruction on failure).
