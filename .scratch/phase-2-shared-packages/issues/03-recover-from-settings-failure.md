# 03: Recover from a settings failure

Status: done

**What to build:** Recover from a temporary workspace settings failure with Retry and a support reference when available.

**Blocked by:** [02. Open the workspace with validated settings](02-open-workspace-with-validated-settings.md#02-open-the-workspace-with-validated-settings)

## Acceptance criteria

- [x] Start with a failing browser test that observes the approved English error, then uses Retry to load settings through the real Fastify stack with Postgres absent. Cover the approved fallback when a response cannot be used.
- [x] Exercise malformed input through a test-only Zod procedure and exercise an unexpected Fastify failure. Assert the exact public error shape and that its request ID matches the structured log. Exclude raw input and exception text.
- [x] Generate and verify internal OpenAPI for the input-free settings operation and its public error schema as a build artifact.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the Retry and fallback tests in `tests/e2e/workspace-settings.e2e.ts`, `apps/api/src/error-handler.test.ts` and `packages/api-contract/tests/lib/openapi.test.ts`.
