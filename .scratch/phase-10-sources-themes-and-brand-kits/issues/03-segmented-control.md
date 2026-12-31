# 03. Add Segmented Control wrapper

Status: needs-triage

**What to build:** Add a `@ui-sdk/react/segmented-control` wrapper inside `@acme/ui` for exclusive single-choice mode switches (always one selected, radio semantics, `followHover` indicator), keeping `ToggleGroup` for multi-select formatting.

**Blocked by:** First Phase 10 (or Phase 12) consumer needing always-one-selected semantics.

[Phase 10 spec](../spec.md) · [Phase 2 ticket 16](../../phase-2-shared-packages/issues/16-phase-gated-ui-sdk-additions.md)

## Scope

- Note: `@ui-sdk/react/segmented-control` is marked `@experimental` in `0.1.0-beta.26`; wrap tightly inside `@acme/ui`.
- Keep `packages/ui/lib/toggle-group.tsx` untouched for multi-select controls (Bold/Italic/Underline).

## Acceptance criteria

- [ ] Wrapper is added only when a real feature surface consumes it.
- [ ] Contract tests cover radio semantics, arrow-key navigation, disabled items, and non-deselect behavior.
- [ ] Keyboard navigation, RTL, Light/Dark tokens, reduced motion, and mobile touch targets are verified.

## Comments
