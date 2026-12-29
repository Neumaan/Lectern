# 18. Choose from a list on any device

Status: ready-for-agent

**What to build** — An account owner picks an option from a popover on a desktop and from the shared phone sheet on a phone.

**Blocked by** — [14 Open menus as a proper sheet on phones](14-migrate-menu-and-context-menu.md), for the shared sheet

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [ ] All Select exports run on UI SDK and keep their names, `data-slot` values and the simple `items` form.
- [ ] Typing the first letters selects an option. Arrow keys, Home and End move through the list.
- [ ] On small touch screens the list uses the shared phone sheet from ticket 14.
- [ ] The value submits with a native form, and an invalid field shows its state.
- [ ] `NativeSelect` and the settings forms are unchanged.

## Comments
