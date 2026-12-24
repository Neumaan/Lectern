# 04. Publish and apply the Authorship palette

Status: ready-for-agent

## What to build

An operator can publish updated Authorship Light and Dark values and see them in the public site and workspace after a page load.

## Blocked by

[02. Publish a display-name change exactly once](02-publish-display-name-exactly-once.md#02-publish-a-display-name-change-exactly-once)

## Spec coverage

[Phase 4 stories 16](../spec.md#user-stories)

## TDD seam

Local authenticated Fastify commands, public HTTP, and the built browser in both modes.

## Acceptance criteria

- [ ] Publish a valid candidate with changed Light and Dark tokens. Assert the documented tokens in each mode on both built apps after a new load without rebuilding.
- [ ] Read the palette through its validated public interface and verify the workspace bootstrap still exposes only the product name and available artifact keys and labels.
- [ ] Assert invalid palette input is rejected, the current published palette is preserved, and the shared stylesheet supports the initialized defaults. Verify Astro applies published values in the browser while initial static HTML retains build-time values.
