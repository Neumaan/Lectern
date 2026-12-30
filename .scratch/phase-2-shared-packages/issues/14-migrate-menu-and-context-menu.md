# 14. Open menus as a proper sheet on phones

Status: ready-for-agent

**What to build** — On a phone, a menu opens as a finished Lectern sheet. On a desktop, it stays a small popover beside its button. Right-click and long-press menus use the same parts.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [x] All Dropdown Menu and Context Menu exports run on UI SDK and keep their names, destructive and inset styles, `data-slot` values and checkbox and radio callbacks.
- [x] The sheet follows the design in the spec: dimmed page, rounded top, handle, 44 pixel rows, safe area, inner scrolling and reduced motion.
- [x] A submenu in the sheet starts with a back row that names the level it leaves. Its words come from the published labels.
- [x] The sheet appears on small touch screens. Desktops and context menus use a popover.
- [x] An action that returns a promise keeps the menu open and marks the row as busy.
- [x] Escape closes only the menu when it is inside a Base UI dialog or sheet, and focus returns to its trigger.
- [x] The sheet's look is one shared piece that Select can reuse.
- [x] Menubar and the other Base UI overlays keep running on Base UI, with the two changes under Comments.

## Comments

**Changed props**

- `closeOnClick` on items is now `closeOnSelect`, UI SDK's name for the same choice. The defaults are the same: plain items close, checkbox and radio items stay open.
- `onSelect` on an item, or `onAction` on the menu, runs the action. Return a promise from either to keep the menu open with a busy row. `onClick` still works as a plain DOM handler.
- A radio item's `value` must be a string. A checkbox item's `value` is optional and is generated when missing.
- `DropdownMenu` takes `presentation`, which defaults to `auto`. Context menus have no such prop.
- Menus read the published labels, so they must be inside `UiKitProvider`.

**Decisions**

- The back row is the submenu's own trigger. UI SDK keeps it above the open submenu and closes only that submenu when it is pressed. A separate row would have needed the trigger hidden, and focus returns to that trigger. Escape and the arrow key toward the parent also go back. Arrow keys inside the submenu do not reach the back row.
- UI SDK renders a popup beside its trigger instead of at the end of the page. A Base UI dialog ignores that a key press was handled, so the menu stops Escape from reaching it.
- With reduced motion, UI SDK fades the sheet in and out. When a submenu changes the sheet's height, a phone sets the new height at once. A sheet forced onto a mouse-driven screen still moves for 200 milliseconds.
- The work is four commits so that each stays under 400 changed lines.
- On touch screens, rows are 44 pixels tall in a popover or context menu too, not only in the sheet. That includes checkbox and radio rows.

**Changes to the Base UI overlays**

- Those that can open inside a drawer draw into a layer above it. Toasts and the phone Sidebar do not. [Ticket 15](15-migrate-drawer.md) explains why.
- Menubar and Combobox share their row style with these menus, so their rows are 44 pixels tall on touch screens too.

**Checked in Chromium, with an emulated phone (390 by 844, touch) and a desktop**

- Menu and Select open as a sheet on the phone and as a popover on the desktop, in Light and Dark.
- A long press opens the context menu on the phone, with 44 pixel rows. Shift+F10 opens it on the desktop, and Escape returns focus to the slide.

**Known limits**

- A phone held sideways is wider than UI SDK's 640 pixel limit, so it gets the popover.
- A slow drag that stops before the finger lifts springs back. A moving swipe closes the sheet.
- Safe-area space and the pressed-row tint still need a look on a real phone.
