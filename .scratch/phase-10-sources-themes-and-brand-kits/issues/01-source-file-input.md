# 01. Add source File Input wrapper

Status: needs-triage

**What to build:** Add a `@ui-sdk/react/file-input` wrapper inside `@acme/ui` for Phase 10 source intake (picker, dropzone, paste target, validation rules, rejection reasons, and mobile `capture`), keeping `Attachment` for displaying selected files.

**Blocked by:** Phase 10 source intake limits and handler spec.

[Phase 10 spec](../spec.md) · [Phase 2 ticket 16](../../phase-2-shared-packages/issues/16-phase-gated-ui-sdk-additions.md)

## Scope

- Pair `File Input` with the existing `Attachment` display component in `packages/ui/lib/messages.tsx`.
- Do **not** install `react-dropzone`.
- Drive accepted types, size limits, and messages from `@acme/config`.

## Acceptance criteria

- [ ] Wrapper is added only when Phase 10 source intake consumes it.
- [ ] Contract tests cover picker, drop, paste, rejection announcements, and max file/size limits.
- [ ] Keyboard navigation, RTL, Light/Dark tokens, reduced motion, and mobile touch targets are verified.

## Comments
