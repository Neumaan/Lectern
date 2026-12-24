# 03. Reject stale concurrent writes

Status: done

**What to build**

Use the versioned database fixture to prove how concurrent writes resolve.

**Blocked by**

[02. Prove Tenant isolation and database-issued IDs](02-tenant-boundary.md#02-prove-tenant-isolation-and-database-issued-ids)

**Spec coverage**

[Phase 3 stories 11](../spec.md#user-stories)

## Acceptance criteria

- [x] Race two writes against the same saved fixture version through the public database package. Assert one succeeds, the other reports a stale write, and the saved content and version match the winner.
- [x] Use deterministic coordination between operations and real Postgres transactions. Keep the fixture schema and data in the test environment.

## Comments

Verified via barrier-coordinated race on Docker Postgres 18 (`APP_PROFILE=local pnpm db:verify:pg`) asserting `winners[0].value.version === 2`, saved row `{ content: winners[0].value.value, version: "2" }`, and loser rejected with `StaleWriteFailure`. `updateVersionedRow` uses a closed allowlist of static SQL statements and Zod coercion for Postgres `bigint` versions.
