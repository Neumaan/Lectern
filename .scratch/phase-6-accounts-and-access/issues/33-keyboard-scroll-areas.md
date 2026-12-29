# 33. Reach every sideways scroll area by keyboard

Status: ready-for-agent

**What to build** — A customer or staff member who uses only a keyboard can scroll any content that is wider than the screen.

**Blocked by** — None

[Phase 6 · Completion evidence](../spec.md#completion-evidence) · [Phase decisions](../decisions.md)

- [x] `Table` in `@acme/ui`: the scroll area takes focus. On a phone, the staff console's version history and audit log could not be scrolled by keyboard (axe `scrollable-region-focusable`, WCAG 2.1.1).
- [ ] `CodeBlock` and `Chart` in `@acme/ui` have the same scroll area without focus. No audited page shows them yet.
- [ ] Decide whether `.oxlintrc.json` should allow a focusable scroll area. The lint rule `jsx-a11y/no-noninteractive-tabindex` contradicts the axe rule here, so `Table` carries a suppression that links to this ticket. The lint configuration needs a human reviewer.

## Comments

- 2026-12-29: Found by `tests/e2e/accessibility.e2e.ts` once the staff console had published versions.
