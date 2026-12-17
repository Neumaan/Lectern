# D-027 — Editor and UI libraries

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §§13, 24–27; techstack research set
- **Status:** accepted

## Decision

The UI uses shadcn/ui with Tailwind CSS v4 and Phosphor icons, exported from `@acme/ui`. The editor uses TanStack Router and TanStack Query, Zustand with Immer patches for undo and redo, XState for multi-step flows, Tiptap for rich text, react-moveable for element transforms and Recharts for charts. dnd-kit is not added until a real use appears. Library choices are defaults in configuration, not literals in business code.

## Consequences

Redux Toolkit, Lexical, Chart.js and a separate mobile UI kit are not used. Exported charts map to native PowerPoint objects through the exporter in D-028.

The Slides editor updates the local canvas as the owner types, places, moves or resizes elements. Persist the completed edit as a versioned change. A drag or resize gives continuous visual feedback while the gesture is in progress and records a single undoable change when it completes.

Show selection-specific controls with Ask AI. For example, selected text gets text controls, and selected images get image controls for actions such as crop and reposition. Scope a selection-level AI edit to the selected content. Support an AI layout change that retains the slide's content and an explicit AI edit across selected slides or the deck. Ask AI can also insert one slide at a chosen position. Keep each AI revision undoable as a single change. Provide an approved icon library for manual and AI authoring. [Editor workflows](../03-spec/product.md#artifact-controls-and-slide-editing)

Support direct manipulation with touch and pointer input. Keep the editor responsive on phones and tablets as well as desktop and laptop browsers. Keep the configured slide canvas and adapt the editing controls and viewport to the device. [Launch browsers](../03-spec/testing.md#launch-browsers)
