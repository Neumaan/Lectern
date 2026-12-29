# 15. Edit beside a small drawer

Status: ready-for-agent

**What to build** — On a phone, an account owner can rest a drawer at several heights and keep using the page while it is small.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [x] All Drawer exports run on UI SDK and keep their names, `data-slot` values and four directions.
- [x] Snap points move the drawer to each height. A drawer without snap points behaves as before.
- [x] Below the chosen threshold, the page behind accepts presses and scrolling. Above it, the drawer is modal.
- [x] The handle changes the height from the keyboard and has a published label.
- [x] Content can opt out of dragging the drawer.
- [x] Escape, an outside press and a swipe close the drawer, and focus returns to its trigger.

## Comments

### Implementation notes

Changed props and parts:

- `swipeDirection` is gone. UI SDK derives the swipe from `direction`.
- `direction` on `DrawerContent` is gone. UI SDK moves the whole drawer from one edge, so `direction` belongs to `Drawer`. `side` is not accepted, so there is one name for it.
- `render` on `DrawerContent` is gone. The kit uses it to add the sheet height and the reduced motion rule.
- `DrawerPortal` only groups its children. UI SDK renders in place and uses the browser's top layer. Pass `container` to `Drawer` or `DrawerContent` to render elsewhere.
- Other Base UI options, such as `handle` and `disablePointerDismissal`, are replaced by UI SDK's `controller` and `closeOnOutsidePress`.
- `modal={false}` and `modal="trap-focus"` show no dimmed overlay, because the page stays usable.
- With snap points, the sheet is as tall as its largest one. With a `"content"` snap point it keeps its own height.
- The bar and handle of a top drawer sit at its bottom edge, the edge that stays on screen.
- `DrawerContent` is a flex column, so a direct child button fills its width. Put buttons in `DrawerFooter`.
- A side drawer with snap points has no handle, so it cannot be resized from the keyboard.

What a caller should know:

- `Slider` keeps its own drags. UI SDK already leaves native fields alone. Any other control with its own drag needs `data-drawer-no-drag`.
- Base UI popups opened inside a drawer draw into a layer above it, so they stay usable and do not close it. A popup built straight on Base UI needs `layeredPortal` for this.
- Toasts are still hidden behind an open modal drawer.
- A drawer opened from inside a Base UI dialog works. Escape closes only the drawer.

UI SDK fades the open and close under reduced motion but still slides between heights. The kit ends that slide at once.
