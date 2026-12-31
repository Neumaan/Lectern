# 03. Run Slides canvas UI SDK behaviors spike

Status: needs-triage

**What to build:** Spike UI SDK core canvas behaviors (`createViewport`, `createSelection`, `createLasso`, `createMove`, `createResize`, `createReorder`) on a real Slides editor surface and compare against `react-moveable` before choosing the canvas owner for Phase 12.

**Blocked by:** Phase 12 editor stage contract and D-027 evaluation.

[Phase 12 spec](../spec.md) · [D-027](../decisions.md#d-027--editor-and-ui-libraries) · [Phase 2 ticket 16](../../phase-2-shared-packages/issues/16-phase-gated-ui-sdk-additions.md)

## Scope

- Ensure each gesture has exactly one owner (do not mix overlapping transform handlers).
- Test zoomed coordinate conversion (1920 × 1080 stage scaled to desktop/tablet/phone viewports).
- Test free-angle rotation (UI SDK core behaviors lack a rotate helper — compare with `react-moveable`).
- Test grouping, snapping, multi-select lasso, keyboard nudging, touch drag, and one undo per completed gesture.

## Acceptance criteria

- [ ] Working spike compares UI SDK behaviors vs `react-moveable` across zoom, move, resize, rotate, group, and undo.
- [ ] Decision recorded in Phase 12 `decisions.md` before building the full editor canvas.

## Comments
