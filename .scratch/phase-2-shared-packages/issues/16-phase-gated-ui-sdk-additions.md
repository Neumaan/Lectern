# 16: Phase-gated new UI SDK additions

Status: needs-triage

**What to build:** Track the approved new UI SDK components that have no shadcn equivalent (or complement existing components without removing them). Implement each just-in-time with its owning product phase rather than adding unused wrappers in Phase 2.

**Blocked by:** Owning feature phases (Phase 9, Phase 10, Phase 12) and tickets 11–18.

[Spec](../ui-sdk-migration-spec.md) · [Out of scope](../ui-sdk-migration-spec.md#out-of-scope)

## Planned slices

| Owning phase                    | Components                                                                                        | Stability in `0.1.0-beta.26` | Notes                                                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 9 (chat composer)         | `Token Input` + `Trigger Menu` (+ optional `ChatTextarea`)                                        | `@stable`                    | `@slide` / `@source` mentions, IME-safe submit, async `AbortSignal` loader. Keep form `Textarea` in `forms.tsx`.                                        |
| Phase 10 (sources & brand kits) | `File Input`                                                                                      | `@stable`                    | Picker + dropzone + paste target + validation rules. **Keep `Attachment`** for display. Avoid installing `react-dropzone`.                              |
| Phase 10 (sources & brand kits) | `Color Picker`                                                                                    | `@experimental`              | Brand/slide colors (`oklch`, `p3`, eyedropper, alpha, `onValueCommit`). Wrap tightly in `@acme/ui`.                                                     |
| Phase 10 (sources & brand kits) | `Segmented Control`                                                                               | `@experimental`              | Always-one-selected radio semantics with `followHover` indicator. **Keep `ToggleGroup`** for multi-select formatting.                                   |
| Phase 12 (Slides editor)        | `Image Cropper`                                                                                   | `@experimental`              | `box`/`frame`, ratios, circle/rect, flip, quarter-turn rotate, `onCropCommit`. Avoid installing `react-easy-crop`.                                      |
| Phase 12 (Slides editor)        | `Tree`                                                                                            | `@stable`                    | Slide layers and future Docs outlines (`loadChildren`, `find-in-page`, keyboard reveal).                                                                |
| Phase 12 (canvas spike)         | `createViewport`, `createSelection`, `createLasso`, `createMove`, `createResize`, `createReorder` | Core behaviors               | Evaluate against `react-moveable` (one owner per gesture; check free-angle rotation, zoom coordinates, grouping, touch/keyboard, one undo per gesture). |

## Acceptance criteria

- [ ] Each slice splits into its own ticket under its owning phase before implementation.
- [ ] Experimental exports (`Color Picker`, `Segmented Control`, `Image Cropper`) stay wrapped inside `@acme/ui` with contract tests.
- [ ] Neither `react-easy-crop` nor `react-dropzone` is installed when `Image Cropper` and `File Input` cover the workflow.
- [ ] Each slice verifies keyboard navigation, RTL, Light/Dark tokens, reduced motion, and mobile touch targets before merging.

## Comments
