# 16: Phase-gated new UI SDK additions

Status: needs-triage

**What to build:** Track the approved new UI SDK components that have no shadcn equivalent (or complement existing components without removing them). Implement each just-in-time with its owning product phase rather than adding unused wrappers in Phase 2.

**Blocked by:** Owning feature phases (Phase 9, Phase 10, Phase 12) and tickets 11–18.

[Spec](../ui-sdk-migration-spec.md) · [Out of scope](../ui-sdk-migration-spec.md#out-of-scope)

## Planned slices

| Owning phase                    | Components                                                                                        | Stability in `0.1.0-beta.26` | Ticket                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------- |
| Phase 9 (chat composer)         | `Token Input` + `Trigger Menu` (+ optional `ChatTextarea`)                                        | `@stable`                    | [01](../../phase-9-chats-artifacts-and-library/issues/01-chat-token-input-and-trigger-menu.md) |
| Phase 10 (sources & brand kits) | `File Input`                                                                                      | `@stable`                    | [01](../../phase-10-sources-themes-and-brand-kits/issues/01-source-file-input.md)              |
| Phase 10 (sources & brand kits) | `Color Picker`                                                                                    | `@experimental`              | [02](../../phase-10-sources-themes-and-brand-kits/issues/02-brand-color-picker.md)             |
| Phase 10 (sources & brand kits) | `Segmented Control`                                                                               | `@experimental`              | [03](../../phase-10-sources-themes-and-brand-kits/issues/03-segmented-control.md)              |
| Phase 12 (Slides editor)        | `Image Cropper`                                                                                   | `@experimental`              | [01](../../phase-12-editor-presenter-and-fidelity/issues/01-image-cropper.md)                  |
| Phase 12 (Slides editor)        | `Tree`                                                                                            | `@stable`                    | [02](../../phase-12-editor-presenter-and-fidelity/issues/02-outline-and-layers-tree.md)        |
| Phase 12 (canvas spike)         | `createViewport`, `createSelection`, `createLasso`, `createMove`, `createResize`, `createReorder` | Core behaviors               | [03](../../phase-12-editor-presenter-and-fidelity/issues/03-canvas-behaviors-spike.md)         |

## Acceptance criteria

- [x] Each slice splits into its own ticket under its owning phase before implementation.
- [ ] Experimental exports (`Color Picker`, `Segmented Control`, `Image Cropper`) stay wrapped inside `@acme/ui` with contract tests.
- [ ] Neither `react-easy-crop` nor `react-dropzone` is installed when `Image Cropper` and `File Input` cover the workflow.
- [ ] Each slice verifies keyboard navigation, RTL, Light/Dark tokens, reduced motion, and mobile touch targets before merging.

## Comments

- 2026-12-31: Split all 7 slices into `needs-triage` tickets under Phases 9, 10, and 12. Remaining criteria stay open until each owning phase ships its slice.
