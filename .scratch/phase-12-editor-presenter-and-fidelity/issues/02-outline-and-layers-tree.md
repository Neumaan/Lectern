# 02. Add outline and layers Tree wrapper

Status: needs-triage

**What to build:** Add a `@ui-sdk/react/tree` wrapper inside `@acme/ui` for Phase 12 slide layers and future Docs outlines (`loadChildren`, `find-in-page`, keyboard reveal, single/multi selection).

**Blocked by:** Phase 12 editor outline/layers spec.

[Phase 12 spec](../spec.md) · [Phase 2 ticket 16](../../phase-2-shared-packages/issues/16-phase-gated-ui-sdk-additions.md)

## Scope

- Wrap `@ui-sdk/react/tree` (`@stable`) inside `@acme/ui` with Authorship tokens and `@acme/config` `uiLabels`.
- Reuse for future Docs outlines without coupling to Slides state.

## Acceptance criteria

- [ ] Wrapper is added only when the Phase 12 layers/outline panel consumes it.
- [ ] Contract tests cover expand/collapse, keyboard reveal, selection mode, and indeterminate checkboxes if enabled.
- [ ] Keyboard navigation, RTL, Light/Dark tokens, reduced motion, and mobile touch targets are verified.

## Comments
