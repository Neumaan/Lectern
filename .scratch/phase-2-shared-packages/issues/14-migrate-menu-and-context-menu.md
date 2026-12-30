# 14. Open menus as a proper sheet on phones

Status: ready-for-agent

**What to build** — On a phone, a menu opens as a finished Lectern sheet. On a desktop, it stays a small popover beside its button. Right-click and long-press menus use the same parts.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [ ] All Dropdown Menu and Context Menu exports run on UI SDK and keep their names, destructive and inset styles, `data-slot` values and checkbox and radio callbacks.
- [ ] The sheet follows the design in the spec: dimmed page, rounded top, handle, 44 pixel rows, safe area, inner scrolling and reduced motion.
- [ ] A submenu in the sheet starts with a back row that names the level it leaves. Its words come from the published labels.
- [ ] The sheet appears on small touch screens. Desktops and context menus use a popover.
- [ ] An action that returns a promise keeps the menu open and marks the row as busy.
- [ ] Escape closes only the menu when it is inside a Base UI dialog or sheet, and focus returns to its trigger.
- [ ] The sheet's look is one shared piece that Select can reuse.
- [ ] Menubar and the other Base UI overlays are unchanged.

## Comments
