# 13. Search, open and run commands

Status: ready-for-agent

**What to build** — An account owner can find a command by name or related word, open a page of choices, run a command, and return to their work.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [ ] All ten Command exports run on UI SDK and keep their names and published labels.
- [ ] Matching letters are highlighted, and keywords find a command by another name.
- [ ] A nested page opens from a command. Backspace in an empty search goes back one page.
- [ ] The palette dialog closes when a command is chosen and returns focus to its trigger. A caller can opt out. Opening a page does not close it.
- [ ] A command that returns a promise shows that it is working and ignores repeat presses.
- [ ] The empty message shows only when nothing matches.
- [ ] `cmdk` is gone from the package and the lockfile.

## Comments
