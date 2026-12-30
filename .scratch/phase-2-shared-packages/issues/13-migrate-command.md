# 13. Search, open and run commands

Status: ready-for-agent

**What to build** — An account owner can find a command by name or related word, open a page of choices, run a command, and return to their work.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [x] All ten Command exports run on UI SDK and keep their names and published labels.
- [x] Matching letters are highlighted, and keywords find a command by another name.
- [x] A nested page opens from a command. Backspace in an empty search goes back one page.
- [x] The palette dialog closes when a command is chosen and returns focus to its trigger. A caller can opt out. Opening a page does not close it.
- [x] A command that returns a promise shows that it is working and ignores repeat presses.
- [x] The empty message shows only when nothing matches.
- [x] `cmdk` is gone from the package and the lockfile.

## Comments

The three new exports are `CommandGroupLabel`, `CommandItemText` and `CommandPage`. These props changed because UI SDK works differently from `cmdk`:

- `CommandEmpty` goes outside `CommandList`, because a listbox may hold only commands and groups.
- `CommandEntry` calls `onSelect` with the event, not with the command's value. Use `onAction` on `CommandRoot` to get the value.
- `CommandRoot` uses `label` to name the whole palette. Before, it named the search field and hid the field's own `aria-label`. The field now uses its own name: the caller's `aria-label`, or the published "Search commands..." label.
- `CommandRoot` takes UI SDK's `filter` in place of `cmdk`'s `filter` and `shouldFilter`. `vimBindings` and `forceMount` are gone.
- `CommandShortcut` works only inside a Command. It shows its command's `shortcut` unless it has children, and screen readers hear `aria-keyshortcuts` instead.

Escape clears the search first, then goes back a page, then closes the palette. `CommandRoot` stops an Escape that the search field already used, so this also holds inside any other Base UI popup.

`Command` gains `onDone`, which runs when a chosen command finishes. `CommandDialog` uses it to close and gains `closeOnSelect`, which is on by default.

A failed command leaves the palette open and stops showing as busy. It shows no error text, so the caller reports the failure.

An open page shows its name and a Back button, because a phone keyboard has no Escape key. The simple `Command` and `CommandDialog` include it. A palette composed from the parts adds its own.
