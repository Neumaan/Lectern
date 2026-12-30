# 03. Recover a committed publication when delivery fails

Status: done

## What to build

An operator can recover a committed change after a failure writing the public copy while users continue to receive the previous valid settings.

## Blocked by

[02. Publish a display-name change exactly once](02-publish-display-name-exactly-once.md#02-publish-a-display-name-change-exactly-once)

## Spec coverage

[Phase 4 stories 13–15](../spec.md#user-stories)

## TDD seam

Local authenticated Fastify commands and public HTTP with real Postgres and the actual durable copy.

## Acceptance criteria

- [x] Force public copy delivery to fail after a real Postgres commit. Assert a retryable public update pending result, the committed settings version and audit record, and the previous valid public response.
- [x] Restore the writable copy and retry with the same key. Assert the committed version becomes public without a second database publication or audit entry. A caller who lost permission cannot repair delivery via replay.
- [x] Publish a newer version before retrying the older operation. Assert the newer public copy remains visible and the older result is reconciled without a new effect.
- [x] Exercise explicit authorized repair after interrupted delivery, including startup with the previous durable copy. Assert that idle public reads and liveness still leave Postgres alone.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the [Phase 4 result](../../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) and `apps/api/src/public-settings-store.test.ts`, `apps/api/src/runtime-settings-service.test.ts` and `apps/api/src/runtime-settings-delivery.test.ts`.
