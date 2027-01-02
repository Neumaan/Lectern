# 14. Build the shared header, footer and page frame

Status: done

**What to build** — Every public page has the chosen header and footer, on phone and desktop.

**Blocked by** — [01 Choose the marketing design](01-choose-design.md), [04 Show Open workspace to signed-in customers](04-signed-in-flag.md), [11 Publish marketing content as settings](11-marketing-settings.md)

[Decisions](../decisions.md#round-3-navigation-and-visual-direction) Q29–Q33 · [Decisions](../decisions.md#round-4-marketing-design) Q55–Q59, Q88–Q92 · [Design spec](../marketing-site-spec.md)

- [x] Build the full-width header, its compact form on scroll, the menus, the phone drawer and the footer from the chosen design and settings.
- [x] Put the light and dark switch in the footer and the phone menu. Remember the choice and apply it before the first paint.
- [x] Fix audit items 1, 4 to 6, 10 and 11.
- [x] Every link works by keyboard and screen reader, and without the effects. Honor reduced motion.
- [x] Use the shared design system colors, Albert Sans and both light and dark modes. The light page background is white instead of Paper, and the site opens in light mode. Record the white background as a site-only row in the design system’s variant table. Add no separate marketing palette. Amber appears only on AI marks and blue only on guests. The footer booklet uses the violet, slate, orange, green and taupe chart values.
- [x] Set a page weight and speed budget and check it in the existing Lighthouse run.

## Comments

2027-01-02. Added the appearance control to the existing Starlight footer and theme slot. Built-stack smoke verifies keyboard switching, the light default even on dark devices, persistence across navigation, and axe at mobile and desktop widths. The designed site shell and its phone drawer still need to land.

2027-01-02 (`feat/phase8-complete`): Implemented `SiteLayout.astro`, `SiteHeader.astro`, `SiteFooter.astro`, `BrandMark.astro`, `SlidePreviewLink.astro`, `site-shell.ts`, `site-shell-copy.ts`, and split CSS partials under `apps/site/src/styles/`. Review fixes on `feat/phase8-complete` resolved the dead desktop signup CTA, wired live marketing settings refresh, and fixed the rebuild title. Passed `oxlint`, `ast-grep`, `complexity`, `test-policy`, `knip`, `dup`, `deps:check`, `tsc -b`, `template-copy.test.ts`, `RuntimeHead.test.mjs` (10/10), Vitest unit tests, and real-stack Playwright E2E (`home.e2e.ts` including axe at top/steps/footer/menu in light & dark, native `<dialog>` focus/Escape/return-focus, dark-device light-default + reload persistence). Keeping box 6 open because `lhci autorun` was not executed in this session (existing Lighthouse budgets in `config/lighthouserc.cjs` already enforce 512KB total / 100 KiB script). Stryker mutation tests not run.

2027-01-02. On revision `bae4c2eb`, the built-stack Lighthouse test passed all configured budgets across 11 routes with three runs each. Median performance was 0.98 to 1.00 and median total blocking time stayed under 200 ms on every route.
