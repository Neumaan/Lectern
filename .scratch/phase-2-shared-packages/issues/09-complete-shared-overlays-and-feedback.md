# 09: Complete shared overlays and feedback

Status: done

**What to build:** Let users open, navigate and dismiss shared overlays and receive accessible feedback.

**Blocked by:** [07. Apply Authorship to both app shells](07-apply-authorship-to-both-app-shells.md#07-apply-authorship-to-both-app-shells)

## Acceptance criteria

- [x] Start with a failing Storybook interaction test for keyboard dismissal and focus restoration. Verify feedback announcements where applicable.
- [x] Cover Alert, Alert Dialog, Command, Context Menu, Dialog, Drawer, Dropdown Menu, Empty, Hover Card, Popover, Progress, Sheet, Skeleton, Spinner, Toast and Tooltip.
- [x] Use the official Base UI registry source and documented compositions for the applicable entries and demonstrate them with the shared theme.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `packages/ui/stories/overlays.stories.tsx` and `packages/ui/tests/lib/overlays.test.tsx`.
