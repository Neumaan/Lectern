# 11. Publish marketing content as settings

Status: done

**What to build** — Authorized staff change the public site’s text, menus and sections without a deploy.

**Blocked by** — None — can start immediately

[Decisions](../decisions.md#pricing-and-configuration) Q23 · [Decisions](../decisions.md#round-3-navigation-and-visual-direction) Q29–Q32 · [Decisions](../decisions.md#round-4-staff-controls-and-publishing) Q69 · [Design spec](../marketing-site-spec.md) · [Limits to test](../marketing-site-spec.md#testing-decisions)

- [x] Add settings for section order and visibility, headlines, calls to action, header and footer entries, featured templates and examples, artwork, motion presets, onboarding guidance, the default billing interval, the recommended plan, the country list and search metadata, with defaults and bounds.
- [x] Refuse scripts, HTML and links to unknown pages. An empty group disappears.
- [x] The header order, menus and footer groups start as the decisions record them.
- [x] Publishing, history, rollback and audit use the existing settings page. Preview changes to the artwork, motion preset and billing interval before publishing. A rollback restores the earlier content.

## Comments

Split into two stacked PRs to stay under the 400-line `pnpm pr:size` limit:

- `feat/phase8-11-marketing-settings` (`9fe2ed86`): `packages/config` marketing settings schema, defaults, projection, API review test, and regenerated `docs/api/openapi-internal-baseline.json` (377 non-generated lines vs `stage`).
- `feat/phase8-11-marketing-preview`: staff console marketing preview (`MarketingPreview`), copy keys in `content-copy.ts` / `defaults/content.json`, draft wiring, unit tests, real-stack E2E (`staff-console-page.e2e.ts`), and closing this ticket.

Verified:

- Full `pnpm check` passed on `feat/phase8-11-marketing-preview` (before closing this ticket): `oxfmt --check` (919 files), `oxlint --type-aware --deny-warnings` (814 files, 0 warnings/errors), `syncpack lint`, `depcruise` (893 modules, 2889 dependencies), `complexity`, `test-policy`, `tickets`, `ast-grep scan`, `ui-routes`, Vitest (431 files / 2024 tests), `ast-grep test` (15/15), and `tsc -b`.
- Real-stack E2E: `pnpm build:local` (4/4) and `apps/web/src/staff-console-page.e2e.ts` (6/6 passed: preview without mutating `/public/content`, publish to `/public/content`, rollback restores it).
- `pnpm dup` (0 clones), `pnpm knip`, and `pnpm deps:check` passed.

Not run: Stryker mutation tests on changed files.
