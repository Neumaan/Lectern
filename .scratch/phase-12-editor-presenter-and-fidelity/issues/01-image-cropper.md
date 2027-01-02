# 01. Add Image Cropper wrapper

Status: needs-triage

**What to build:** Add a `@ui-sdk/react/image-cropper` wrapper inside `@acme/ui` for the Phase 12 Slides editor (`box`/`frame` modes, aspect ratios, rectangle/circle shape, flip, quarter-turn rotate, `onCropCommit`).

**Blocked by:** Phase 12 media editing workflow spec.

[Phase 12 spec](../spec.md) · [Phase 2 ticket 16](../../phase-2-shared-packages/issues/16-phase-gated-ui-sdk-additions.md)

## Scope

- Note: `@ui-sdk/react/image-cropper` is marked `@experimental` in `0.1.0-beta.26`; wrap tightly inside `@acme/ui`.
- Do **not** install `react-easy-crop`.
- Quarter-turn rotate only inside the cropper; free-angle rotation stays owned by the canvas transform layer.

## Acceptance criteria

- [ ] Wrapper is added only when the Phase 12 media editor consumes it.
- [ ] Contract tests cover `onCropCommit`, aspect ratio lock, zoom bounds, flip, quarter-turn rotate, and keyboard control.
- [ ] Keyboard navigation, RTL, Light/Dark tokens, reduced motion, and mobile touch-drag are verified.

## Comments
