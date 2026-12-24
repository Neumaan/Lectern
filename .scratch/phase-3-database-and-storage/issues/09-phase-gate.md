# 09. Record Phase 3 acceptance evidence

Status: done

**What to build**

Collect evidence for the agreed Phase 3 gate from one revision.

**Blocked by**

[03. Reject stale concurrent writes](03-stale-writes.md#03-reject-stale-concurrent-writes) · [04. Keep database lifecycle independent of liveness](04-database-runtime.md#04-keep-database-lifecycle-independent-of-liveness) · [06. Expire temporary copies and define storage accounting](06-temporary-copy-expiry.md#06-expire-temporary-copies-and-define-storage-accounting) · [07. Specify write replay and outbox delivery](07-write-replay-and-outbox.md#07-specify-write-replay-and-outbox-delivery) · [08. Specify recovery across Postgres and object storage](08-object-consistency.md#08-specify-recovery-across-postgres-and-object-storage)

**Spec coverage**

[Phase 3 stories 27, 28](../spec.md#user-stories)

## Acceptance criteria

- [x] Record revision, environment, commands and results for fresh migration, UUIDv7 generation, application-role isolation, stale-write rejection, storage contract checks and independent bootstrap and liveness.
- [x] Run pnpm check, pnpm knip, pnpm dup and pnpm deps:check. Use PGlite only for compatible cases and matching Postgres 18 for database-specific evidence.
- [x] Summarize required live R2 and Neon staging checks and later workflow evidence in the implementation PR verification section.

## Comments

Recorded in `docs/testing.md#phase-3-database-and-storage` against base revision `b9504fb` on Windows with Node.js `v26.15.1`, pnpm `12.29.0`, and Docker Postgres 18 (`slides-postgres-18`). Deferred live Neon/R2 staging checks belong to Phase 5; feature workflow proofs belong to Phases 4, 10, 13, 14, and 15.
