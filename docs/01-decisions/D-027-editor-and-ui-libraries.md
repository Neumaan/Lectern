# D-027 — Editor and UI libraries

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §§13, 24–27, 32
- **Status:** accepted

## Decision

The shared UI uses shadcn/ui's Base UI variants with Tailwind CSS v4 and Lucide icons through `@acme/ui`. Use shadcn/ui AI Elements patterns for chat, prompts, approvals, sources and progress wherever they fit an implemented workflow. Vercel AI SDK UI handles chat state and streaming.

Phase 2 includes the official Base UI catalog and recipe compositions, with Authorship styling shared across the public and workspace shells. [Phase 2 UI scope](../../.scratch/phase-2-shared-packages/spec.md#ui-reuse) · [Design spec](../design.md)

The editor uses TanStack Router and TanStack Query, Zustand with Immer patches for undo and redo, XState for multi-step flows, Tiptap for rich text, react-moveable for element transforms and Recharts for charts. Add dnd-kit when a workflow needs it. Library choices are defaults in configuration.

[shadcn/ui Base UI components](https://ui.shadcn.com/docs/components) · [shadcn/ui AI Elements](https://ui.shadcn.com/docs/ai-elements) · [Vercel AI SDK UI](https://ai-sdk.dev/docs/ai-sdk-ui/overview) · [UI SDK](https://ui-sdk.dev/docs) · [Lucide](https://lucide.dev/icons/)

## Consequences

Start the UI SDK evaluation with the Slides canvas. Check viewport pan and zoom, selection and lasso, and zoom-aware movement and resizing. Compare overlapping transforms with the existing react-moveable choice so each gesture has one owner. Verify keyboard and touch input, positioning at different zoom levels, rotation, grouping and one undo per completed gesture on the real editor surface. Lectern owns the canonical slide model and revision history. [UI SDK behaviors](https://ui-sdk.dev/docs/core/behaviors) · [Editor phase](../03-spec/spec-plan.md#phase-12-editor-presenter-and-fidelity)

Redux Toolkit, Lexical, Chart.js and a separate mobile UI kit are not used. Exported charts map to native PowerPoint objects through the exporter in D-028.

The Slides editor updates the local canvas as the owner types, places, moves or resizes elements. Persist the completed edit as a versioned change. A drag or resize gives continuous visual feedback while the gesture is in progress and records a single undoable change when it completes.

Show selection-specific controls with Ask AI. For example, selected text gets text controls, and selected images get image controls for actions such as crop and reposition. Scope a selection-level AI edit to the selected content. Support an AI layout change that retains the slide's content and an explicit AI edit across selected slides or the deck. Ask AI can also insert one slide at a chosen position. Keep each AI revision undoable as a single change. Provide an approved icon library for manual and AI authoring. [Editor workflows](../03-spec/product.md#artifact-controls-and-slide-editing)

Support direct manipulation with touch and pointer input. Keep the editor responsive on phones and tablets as well as desktop and laptop browsers. Keep the configured slide canvas and adapt the editing controls and viewport to the device. [Launch browsers](../03-spec/testing.md#launch-browsers)
