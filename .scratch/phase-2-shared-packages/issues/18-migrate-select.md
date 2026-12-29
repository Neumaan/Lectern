# 18. Choose from a list on any device

Status: ready-for-agent

**What to build** — An account owner picks an option from a popover on a desktop and from the shared phone sheet on a phone.

**Blocked by** — [14 Open menus as a proper sheet on phones](14-migrate-menu-and-context-menu.md), for the shared sheet

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [x] All Select exports run on UI SDK and keep their names, `data-slot` values and the simple `items` form.
- [x] Typing the first letters selects an option. Arrow keys, Home and End move through the list.
- [x] On small touch screens the list uses the shared phone sheet from ticket 14.
- [x] The value submits with a native form, and an invalid field shows its state.
- [x] `NativeSelect` and the settings forms are unchanged.

## Comments

- The trigger shows the item's label straight away. The old one showed the raw value until the list was first opened.
- The list opens below the trigger, lines up with its start and is at least as wide.
- `SelectValue` children functions receive UI SDK's state, not the value. `items` on `SelectRoot` must be an array, and `className` is a string.
- Inside a `Field`, `validate` receives the submitted string. An empty choice is `""`, and several values are joined with commas.
- Put an `id` on `SelectRoot`, not on the trigger, or a press on the field's label does nothing.
- The `Field` wiring uses UI SDK's experimental `PartAttributesProvider`. Contract tests cover it, so check them on each UI SDK update.
