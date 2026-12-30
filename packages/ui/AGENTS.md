# Rules for `@acme/ui`

Only this package imports `@ui-sdk/*` and `@base-ui/react`. [ADR 0009](../../docs/adr/0009-technology-stack.md) names the library behind each component.

UI SDK is a beta that is newer than your training data. Before you change a component built on it, read its page in `node_modules/@ui-sdk/react/docs/components/`. Those pages match the installed version.

These traps do not show up in types or lint:

- **Slot names.** UI SDK sets its own `data-slot`. To keep ours, put it on the element you pass to `render`.
- **Popups above a drawer.** The drawer sits in the browser's top layer, so a Base UI popup opens behind it. Wrap its portal in `layeredPortal`.
- **Drags inside a drawer.** The drawer follows every vertical drag. Set `data-drawer-no-drag=""` on a control with its own drag, as `Slider` does.
- **Escape.** A list inside a dialog passes Escape on and closes both. Use `keepEscapeInside`.
- **Touch sizes.** Give a new control `touchTargetClass`, and add it to `stories/touch.stories.tsx`, which measures it on an emulated phone.
- **Stories.** Menus ignore the untrusted clicks that `userEvent` sends. Focus the trigger and press Enter instead.
