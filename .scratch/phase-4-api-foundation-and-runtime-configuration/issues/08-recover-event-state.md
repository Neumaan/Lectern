# 08. Recover event state through reconnect and polling

Status: done

## What to build

A client can recover a missed update or expired cursor from authoritative current state and use polling when streaming is unavailable.

## Blocked by

None (can start immediately).

## Spec coverage

[Phase 4 stories 24–25](../spec.md#user-stories)

## TDD seam

Actual Fastify SSE and polling HTTP with deterministic source and cursor controls.

## Acceptance criteria

- [x] Drive a deterministic event source through actual SSE HTTP. Disconnect after a known event and reconnect after later updates. Assert the restored current state and subsequent delivery.
- [x] Expire a cursor deterministically and show that reconnect returns the current state and resumes from it.
- [x] Exercise stream unavailability and poll the same state. Verify the polled result equals the recovered stream state for the same source state. Keep feature-specific payloads and retention with the jobs and comments workflows.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the [Phase 4 result](../../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) and `apps/api/src/event-stream-routes.test.ts` and `apps/api/src/event-stream.test.ts`.
