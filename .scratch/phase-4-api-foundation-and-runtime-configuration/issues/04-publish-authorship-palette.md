# 04. Publish and apply the Authorship palette

Status: done

## What to build

An operator can publish updated Authorship Light and Dark values and see them in the public site and workspace after a page load.

## Blocked by

[02. Publish a display-name change exactly once](02-publish-display-name-exactly-once.md#02-publish-a-display-name-change-exactly-once)

## Spec coverage

[Phase 4 stories 16](../spec.md#user-stories)

## TDD seam

Local authenticated Fastify commands, public HTTP, and the built browser in both modes.

## Acceptance criteria

- [x] Publish a valid candidate with changed Light and Dark tokens. Assert the documented tokens in each mode on both built apps after a new load without rebuilding.
- [x] Read the palette through its validated public interface and verify the workspace bootstrap still exposes only the product name and available artifact keys and labels.
- [x] Assert invalid palette input is rejected, the current published palette is preserved, and the shared stylesheet supports the initialized defaults. Verify Astro applies published values in the browser while initial static HTML retains build-time values.

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the [Phase 4 result](../../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) and the published palette in `tests/e2e/workspace-settings.e2e.ts` and `packages/config/tests/lib/ui.test.ts`.
