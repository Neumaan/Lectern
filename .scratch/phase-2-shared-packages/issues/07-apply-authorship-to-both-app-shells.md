# 07: Apply Authorship to both app shells

Status: done

**What to build:** Show the shared Authorship theme on the public site and workspace, following the system color scheme on first visit.

**Blocked by:** [02. Open the workspace with validated settings](02-open-workspace-with-validated-settings.md#02-open-the-workspace-with-validated-settings)

## Acceptance criteria

- [x] Start with a failing browser assertion against the built shells. Verify Light and Dark resolve from system preference and that both shells consume the shared configured semantic tokens.
- [x] Verify the approved text and focus roles in both modes, Slate and Warm Taupe app chart tokens, and reduced motion behavior.
- [x] Demonstrate a shared control in Storybook with keyboard activation and visible focus. Show that the built app consumes the same shared styling.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `tests/e2e/authorship-theme.e2e.ts`, `tests/e2e/ui.e2e.ts` and `packages/config/tests/lib/ui.test.ts`.
