# 12. Resize, collapse and remember panels

Status: ready-for-agent

**What to build** — An account owner can resize panels by pointer, touch or keyboard, collapse one, reset it, and find the layout as they left it.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [ ] The four Resizable exports run on UI SDK and keep their names, `data-slot` values and the published divider label.
- [ ] Arrow keys, Shift with an arrow, Home, End and Enter work from the divider. A double-click resets it.
- [ ] `autoSaveId` restores the layout after a reload. `onLayoutCommit` reports once when a change ends.
- [ ] `react-resizable-panels` is gone from the package, the lockfile and the release-age exceptions.

## Comments
