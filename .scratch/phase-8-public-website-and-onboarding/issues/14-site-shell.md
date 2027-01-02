# 14. Build the shared header, footer and page frame

Status: ready-for-agent

**What to build** — Every public page has the chosen header and footer, on phone and desktop.

**Blocked by** — [01 Choose the marketing design](01-choose-design.md), [04 Show Open workspace to signed-in customers](04-signed-in-flag.md), [11 Publish marketing content as settings](11-marketing-settings.md)

[Decisions](../decisions.md#round-3-navigation-and-visual-direction) Q29–Q33 · [Decisions](../decisions.md#round-4-marketing-design) Q55–Q59, Q88–Q92 · [Design spec](../marketing-site-spec.md)

- [ ] Build the full-width header, its compact form on scroll, the menus, the phone drawer and the footer from the chosen design and settings.
- [ ] Put the light and dark switch in the footer and the phone menu. Remember the choice and apply it before the first paint.
- [ ] Fix audit items 1, 4 to 6, 10 and 11.
- [ ] Every link works by keyboard and screen reader, and without the effects. Honor reduced motion.
- [ ] Use the shared design system colors, Albert Sans and both light and dark modes. The light page background is white instead of Paper, and the site opens in light mode. Record the white background as a site-only row in the design system’s variant table. Add no separate marketing palette. Amber appears only on AI marks and blue only on guests. The footer booklet uses the violet, slate, orange, green and taupe chart values.
- [ ] Set a page weight and speed budget and check it in the existing Lighthouse run.

## Comments

2027-01-02. Added the appearance control to the existing Starlight footer and theme slot. Built-stack smoke verifies keyboard switching, the light default even on dark devices, persistence across navigation, and axe at mobile and desktop widths. The designed site shell and its phone drawer still need to land.
