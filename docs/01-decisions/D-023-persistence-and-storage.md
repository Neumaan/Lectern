# D-023 — Persistence and object storage

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §§13, 22, 27 and the techstack research set
- **Status:** accepted

## Decision

Neon Postgres 18 is the database, accessed through Drizzle and `node-postgres` with short connect/idle timeouts and one retry for transient suspend errors. Primary keys use `uuidv7()` defaults generated in Postgres. The public viewer resolves the artifact's share grant from the [artifact share route](../03-spec/page-map.md#guest-sharing). Migrations use `generate` and `migrate`. Use `push` only on throwaway local branches. Cloudflare R2 holds uploads, generated images, exports and published share snapshots. Every query over user data is owner-scoped and runs in a tenant context.

## Consequences

No application-generated UUIDs, no direct database access from Cloudflare Workers, no pgvector in v1, and no per-PR Neon branches in the first version. The source retention rules govern private originals and temporary processing copies. Test environment rules define where PGlite and Postgres containers run. [Source retention](../03-spec/import-export.md#source-retention) · [Test environments](../03-spec/testing.md#test-environments-and-provider-boundaries)

## Neon Free compute budget

Budget 100 CU-hours per project per month across all computes in the project. Compute usage depends on size and active time. Idle compute suspends after five minutes. Hitting the free compute limit suspends the project's compute until the next billing period or a plan upgrade. [Neon plan limits](https://neon.com/docs/introduction/plans)

Keep routine CI and development database work off hosted Neon. Use a separate staging project and test data for Neon-specific validation. Keep routine liveness probes process-only under D-021. Design periodic work so idle polling and empty flushes leave the database asleep. Track monthly compute use and have a capacity plan before the customer project approaches the limit.
