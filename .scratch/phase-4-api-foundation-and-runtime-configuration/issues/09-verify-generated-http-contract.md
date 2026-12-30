# 09. Exercise generated HTTP and establish the OpenAPI baseline

Status: done

## What to build

A maintainer can run generated contract cases against live HTTP and has a reviewed OpenAPI baseline for later compatibility comparisons.

## Blocked by

[02. Publish a display-name change exactly once](02-publish-display-name-exactly-once.md#02-publish-a-display-name-change-exactly-once)

## Spec coverage

[Phase 4 stories 26](../spec.md#user-stories)

## TDD seam

Generated HTTP routes on a disposable Fastify stack.

## Acceptance criteria

- [x] Generate the internal client-facing contract and OpenAPI artifact from the shared oRPC and Zod contract. Verify the built artifact describes workspace bootstrap, the applicable operator contract, and typed public errors.
- [x] Run the generated HTTP surface on a disposable local stack under the intended public and local operator profiles. Exercise it with Schemathesis and save the run evidence.
- [x] Review and record the initial OpenAPI baseline. Document how subsequent revisions compare against it with oasdiff. Keep the artifact internal.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the [Phase 4 result](../../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) and `packages/api-contract/tests/lib/openapi.test.ts` and `openapi-phase-4-baseline.json`.
