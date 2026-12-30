# 12. Resize, collapse and remember panels

Status: ready-for-agent

**What to build** — An account owner can resize panels by pointer, touch or keyboard, collapse one, reset it, and find the layout as they left it.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [x] The four Resizable exports run on UI SDK and keep their names, `data-slot` values and the published divider label.
- [x] Arrow keys, Shift with an arrow, Home, End and Enter work from the divider. A double-click resets it, or hides and shows a collapsible panel beside it.
- [x] `autoSaveId` restores the layout after a reload. `onLayoutCommit` reports once when a change ends.
- [x] `react-resizable-panels` is gone from the package, the lockfile and the release-age exceptions.

## Comments

### What changed for callers

- **Sizes.** A bare number is now a percentage. In `react-resizable-panels` it was pixels. Strings with `%` still work, and `px` and `rem` work too. `defaultSplit` is still a percentage.
- **Group props.** The old library's `onLayoutChanged`, `defaultLayout` map and `groupRef` are replaced by UI SDK's `onLayoutCommit`, a `defaultLayout` array and `controller`. The kit exports `createResizableController`, because apps cannot import UI SDK.
- **`data-slot`.** UI SDK sets it on every part and ignores the prop. `ResizablePanelGroup` renames its part through `render`, so a caller who passes `render` must set `data-slot="resizable-panel-group"` on that element.
- **Panel padding.** `className` now styles the panel itself, not an inner box. Put padding on the content of a collapsible panel, or the padding keeps the collapsed panel open.
- **Divider.** The simple `Resizable` divider is now a thin line like the composed one. A composed `ResizableHandle` without a name uses the published `resizePanels` label.
- **Double-click.** The simple `Resizable` goes back to `defaultSplit`, even after a saved layout was restored. A composed divider follows UI SDK: it collapses or restores a collapsible panel beside it, or else returns to the layout the group loaded, which can be the saved one. Use the controller's `setLayout` where a composed group needs its defaults back.
- **Saved layouts.** Give each panel of a composed group an `id`. The layout is stored under those ids.

### Left open

- `ui-navigation-contract.test.tsx` still installs an `offsetWidth` stub that Resizable no longer needs. Removing it re-indents the whole test, which would pass the size limit.
- UI SDK calls `document.elementFromPoint` when the pointer moves on a page with a divider, and jsdom has no such method. A unit test that uses `userEvent.click` beside a Resizable needs a fake for it in `tests/fakes`.
