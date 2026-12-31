# 01. Add chat Token Input and Trigger Menu

Status: needs-triage

**What to build:** Add `@ui-sdk/react/token-input` and `@ui-sdk/react/trigger-menu` wrappers inside `@acme/ui` (plus optional `ChatTextarea` via `@ui-sdk/react/textarea`) for the Phase 9 chat composer with `@slide` and `@source` mentions and IME-safe submit.

**Blocked by:** Phase 9 chat persistence and composer spec.

[Phase 9 spec](../spec.md) · [Phase 2 ticket 16](../../phase-2-shared-packages/issues/16-phase-gated-ui-sdk-additions.md)

## Scope

- Keep plain form `Textarea` in `packages/ui/lib/forms.tsx` untouched (`apps/web` uses it).
- Support inline tokens, undo/redo, async `AbortSignal` suggestion loading, and `enter` / `mod+enter` IME-safe submit.
- Wrap `@ui-sdk/react` exports cleanly inside `@acme/ui` with Authorship tokens and `@acme/config` `uiLabels`.

## Acceptance criteria

- [ ] Wrappers are added only when the Phase 9 chat composer consumes them (no unused exports).
- [ ] Contract tests cover token insert/remove/undo, `@` trigger loading and abort, and IME composition guard.
- [ ] Keyboard navigation, RTL, Light/Dark tokens, reduced motion, and mobile touch targets are verified.

## Comments
