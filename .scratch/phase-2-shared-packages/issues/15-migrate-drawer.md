# 15. Edit beside a small drawer

Status: ready-for-agent

**What to build** — On a phone, an account owner can rest a drawer at several heights and keep using the page while it is small.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [ ] All Drawer exports run on UI SDK and keep their names, `data-slot` values and four directions.
- [ ] Snap points move the drawer to each height. A drawer without snap points behaves as before.
- [ ] Below the chosen threshold, the page behind accepts presses and scrolling. Above it, the drawer is modal.
- [ ] The handle changes the height from the keyboard and has a published label.
- [ ] Content can opt out of dragging the drawer.
- [ ] Escape, an outside press and a swipe close the drawer, and focus returns to its trigger.

## Comments
