# 33. Reach every sideways scroll area by keyboard

Status: done

**What to build** — A customer or staff member who uses only a keyboard can scroll any content that is wider than the screen.

**Blocked by** — None

[Phase 6 · Completion evidence](../spec.md#completion-evidence) · [Phase decisions](../decisions.md)

- [x] `Table` in `@acme/ui`: the scroll area takes focus. On a phone, the staff console's version history and audit log could not be scrolled by keyboard (axe `scrollable-region-focusable`, WCAG 2.1.1).
- [x] `CodeBlock` and `Chart` in `@acme/ui` have the same scroll area without focus. No audited page shows them yet.
- [x] Decide whether `.oxlintrc.json` should allow a focusable scroll area. The lint rule `jsx-a11y/no-noninteractive-tabindex` contradicts the axe rule here, so `Table` carries a suppression that links to this ticket. The lint configuration needs a human reviewer.

## Comments

- 2026-12-29: Found by `tests/e2e/accessibility.e2e.ts` once the staff console had published versions.
- 2026-12-31: Made both `CodeBlock` variants and `Chart`'s scroll area focusable with the same linked suppression as `Table`. Remaining item requires a human reviewer to decide on `.oxlintrc.json`.
- 2026-12-31: Human decided to keep the linked `jsx-a11y/no-noninteractive-tabindex` suppressions and leave `.oxlintrc.json` unchanged.
