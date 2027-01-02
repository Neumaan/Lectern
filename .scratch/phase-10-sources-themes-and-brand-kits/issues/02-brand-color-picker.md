# 02. Add brand Color Picker wrapper

Status: needs-triage

**What to build:** Add a `@ui-sdk/react/color-picker` wrapper inside `@acme/ui` for Phase 10 brand kits and slide colors (`oklch`, `p3`, eyedropper, alpha, `onValueCommit`).

**Blocked by:** Phase 10 brand kit and theme editor spec.

[Phase 10 spec](../spec.md) · [Phase 2 ticket 16](../../phase-2-shared-packages/issues/16-phase-gated-ui-sdk-additions.md)

## Scope

- Note: `@ui-sdk/react/color-picker` is marked `@experimental` in `0.1.0-beta.26`; keep the entire API wrapped inside `@acme/ui`.
- Style with Lectern Authorship tokens; keep deck theme colors isolated from app chrome tokens.

## Acceptance criteria

- [ ] Wrapper is added only when Phase 10 brand kit or theme UI consumes it.
- [ ] Contract tests cover `onValueCommit`, hex/oklch formatting, invalid text input, and keyboard control.
- [ ] Keyboard navigation, RTL, Light/Dark tokens, reduced motion, and mobile touch-drag are verified.

## Comments
