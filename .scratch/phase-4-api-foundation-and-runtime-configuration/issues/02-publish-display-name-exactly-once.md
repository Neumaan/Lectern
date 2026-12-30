# 02. Publish a display-name change exactly once

Status: done

## What to build

An authorized local operator can review, publish, and safely retry a display-name change, then see it in both app shells on the next page load.

## Blocked by

[01. Recover public settings after restart](01-recover-public-settings-after-restart.md#01-recover-public-settings-after-restart)

## Spec coverage

[Phase 4 stories 5–13](../spec.md#user-stories)

## TDD seam

Local authenticated Fastify commands, real Postgres, and both built browsers.

## Acceptance criteria

- [x] Review a complete candidate against the active version. Reject malformed or invalid input with a correlated typed error, and reject stale review after a competing publication. Assert invalid or stale requests create no new settings version or audit entry.
- [x] Resolve actor identity and applicable tenant context on the server. Verify that the local harness must be explicitly enabled, untrusted inputs cannot supply permissions, and an actor with history access alone cannot publish.
- [x] Publish through the real Fastify contract backed by local Postgres. Observe the new name on the next load of both built apps without rebuilding. Verify the audit identifies the actor and previous and resulting published settings versions.
- [x] Send identical concurrent requests and replay after success. Observe one committed result, one new version, and one audit entry. Verify changed input under the same scoped key conflicts and replay after revoking permission is denied.
- [x] Prove a request whose commit outcome is uncertain is reconciled with the durable receipt before the write is attempted again. Verify no second version or audit entry.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the [Phase 4 result](../../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) and `tests/e2e/workspace-settings.e2e.ts`, `packages/db/tests/lib/runtime-config.test.ts` and `apps/api/src/runtime-settings-service.test.ts`. Staff identity replaced the local operator harness in Phase 6.
