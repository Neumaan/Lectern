# 06. Roll back settings and preserve pinned versions

Status: done

## What to build

An authorized operator can restore retained settings and new work uses the rollback version while earlier work keeps its original version.

## Blocked by

[03. Recover a committed publication when delivery fails](03-recover-publication-delivery.md#03-recover-a-committed-publication-when-delivery-fails)

## Spec coverage

[Phase 4 stories 10, 19–21](../spec.md#user-stories)

## TDD seam

Local authenticated Fastify commands with real Postgres, public HTTP, and the consuming settings interface for deterministic work.

## Acceptance criteria

- [x] Verify an actor with history access alone can read permitted history and is denied rollback. Require a retained source, a rollback reason, and the reviewed active version. Reject stale rollback or retained values that fail the current schema.
- [x] Publish a rollback as a new immutable settings version, deliver it through the same public copy flow, and assert the restored values are visible. The audit records the actor, prior active version, source version, resulting version, and reason.
- [x] Start deterministic work on one version, publish a change, then roll back. Verify unfinished work and its retry still resolve their recorded version and new work selects the latest active version.
- [x] Verify the rollback, prior versions, audit entries, and replay receipts are retained. Replay a committed rollback and assert one resulting version and audit entry.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the [Phase 4 result](../../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) and `packages/db/tests/lib/runtime-config.test.ts` and `apps/api/src/runtime-settings-service.test.ts`.
