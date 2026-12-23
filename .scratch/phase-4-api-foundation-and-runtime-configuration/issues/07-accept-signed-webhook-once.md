# 07. Accept a signed webhook once

Status: ready-for-agent

## What to build

A valid signed event submitted to local Fastify produces one durable effect even when delivery is repeated.

## Blocked by

None (can start immediately).

## Spec coverage

[Phase 4 stories 22–23](../spec.md#user-stories)

## TDD seam

Actual Fastify HTTP with real local Postgres and an approved signed fixture.

## Acceptance criteria

- [ ] Run an approved signed fixture through actual HTTP to the dedicated route and verify it uses the original request bytes before accepting and validating the event.
- [ ] Submit an invalid signature and a correctly signed invalid payload. Assert safe responses and zero durable effects in real local Postgres.
- [ ] Submit and replay a verified event, including concurrent delivery. Assert the committed result is preserved and exactly one durable effect remains.
- [ ] Keep the proof local and document the provider-specific event identity and live verification handoff.
