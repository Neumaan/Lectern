# 01. Recover public settings after restart

Status: done

## What to build

A local developer can initialize the public settings copy on fresh setup and reopen the workspace after restarting Fastify with Postgres stopped.

## Blocked by

None (can start immediately).

## Spec coverage

[Phase 4 stories 1–4](../spec.md#user-stories)

## TDD seam

Built workspace and public Fastify HTTP.

## Acceptance criteria

- [x] Initialize a fresh installation explicitly from valid deployment settings. Reject invalid initialization input without creating a usable copy.
- [x] Start the built stack, stop Postgres, restart Fastify, and assert that the public bootstrap returns the initialized name and available keys and labels. Verify `/healthz` still reports process liveness and neither request contacts Postgres.
- [x] On a previously initialized installation, remove or corrupt the durable copy and assert a typed public settings error with a request ID. Confirm liveness still succeeds and the public read does not silently restore deployment settings.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the [Phase 4 result](../../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) and `apps/api/src/runtime-settings.test.ts` and `apps/api/src/initialize-public-settings.test.ts`.
