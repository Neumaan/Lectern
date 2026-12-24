# Phase 12 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Build canvas selection, direct manipulation, text, media, shapes, tables, editable charts, notes and contextual controls. Evaluate UI SDK's canvas behaviors in the real Slides editor. Check zoomed coordinates, selection, transforms and one undo per committed gesture before choosing the canvas integration. Complete supported editable PPTX layout import against the Phase 11 contract. [Editor UI decision](decisions.md#d-027--editor-and-ui-libraries)
2. Implement slide ordering, versioned autosave, stale-write handling, undo and version restore. Add Ask Deck, AI insertion and scoped edits, with one undo per AI revision.
3. Add presenter keyboard controls and verify editing, reload, undo and presentation on phone, tablet and desktop.
4. Build spec 12b. Catch clipping, missing assets and overlap, repair layout where possible, ask before dropping facts and surface remaining issues. Verify fixtures across the initial deck languages and supported browsers.

## Spec 11. Slides editor, AI revisions, and presenter

**Depends on.** Specs 7, 9, 10, 15, 19.

**Covers.** Cover text, media, shapes, tables, editable charts and speaker notes. Specify contextual tools, Ask Deck, AI insertion and scoped edits, canvas gestures, slide ordering, autosave, undo, version restore and presenter controls. [Editor behavior](../../docs/product.md#artifact-controls-and-slide-editing) · [Editor decisions](decisions.md#d-027--editor-and-ui-libraries)

**Related sources.** [Artifact routes](../phase-8-public-website-and-onboarding/spec.md#artifact-routes) · [Panels, dialogs and route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states) · [Editor, saved revisions and device scope · Q102–Q105, Q118](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Contextual tools and revision scope · Q130, Q132, Q137](../../docs/archive/research/early-grilling.md#confirmed-decisions) · [AI slide insertion · Q25](../../docs/archive/research/early-grilling.md#index-round-4-decisions) · [D-005](../phase-9-chats-artifacts-and-library/decisions.md#d-005--standalone-app-with-artifact-panel) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage)

**Done when.** A customer can edit on phone, tablet and desktop, reload saved edits, undo a gesture or AI revision as a single change, resolve stale writes and present the deck with keyboard controls.

**Open or to verify.** Verify device performance, selection and touch behavior, and the first deck-language fixtures within the editing workflow.

## Spec 12. Slide rendering and fidelity

**Depends on.** Specs 8 and 9 for inputs. Spec 12a is a prerequisite for spec 10. Spec 12b uses the editor from spec 11.

**Covers.** Phase 11 delivers **12a**, the restricted slide contract, validator, configurable 1920 × 1080 stage, font and asset rules, and structured chart data. Phase 12 delivers **12b**, fidelity checks for clipping, missing assets and unintended overlap, plus layout repair and representative fixtures. Reflow or split content and ask before dropping facts. [Slide format](../phase-11-slide-format-and-ai-workflow/decisions.md#d-017--slide-format-is-restricted-html-with-a-json-index) · [Stage size](decisions.md#d-030--slide-stage-size)

**Related sources.** [Languages and render checks · Q92, Q101](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Layout repair · Q138](../../docs/archive/research/early-grilling.md#confirmed-decisions) · [Slide stage · Q84](../../docs/archive/research/early-grilling.md#23-reconcile-the-notebench-build-plan-with-launch-decisions) · [D-010](decisions.md#d-010--browser-first-rendering-with-the-existing-converter) · [Browser-first rationale](../../docs/adr/0003-browser-first-rendering.md)

**Done when.** Generated slides pass the contract before they are saved. Editor fixtures detect layout and evidence regressions, and unresolved issues stay visible on the affected slide.

**Open or to verify.** Establish fidelity fixtures and derive tolerances from evidence across supported languages and browsers.
