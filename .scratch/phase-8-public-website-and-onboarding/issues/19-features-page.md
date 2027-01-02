# 19. Publish the features page

Status: done

**What to build** — A visitor can read what Lectern does today and how it works.

**Blocked by** — [14 Build the shared header, footer and page frame](14-site-shell.md)

[Decisions](../decisions.md#round-3-navigation-and-visual-direction) Q29 · [Phase 8 · Public website](../spec.md#public-website-and-help) · [Design spec](../marketing-site-spec.md)

- [x] Build `/features` with How it works from settings. Each capability appears only when its setting is on.
- [x] A test fails if a capability that is off is described on the page.

## Comments

2027-01-02 (`feat/phase8-complete`): Built `apps/site/src/routes/features.astro` and `apps/site/src/lib/features-page.ts`. Unit tests (`features-page.test.ts`) verify that turning off any `PublicFeatures` flag removes its capability card and wording. Review fixes on `feat/phase8-complete` aligned glossary wording to `"features"` and completed secondary page SEO metadata. Real-stack Playwright E2E (`public-pages.e2e.ts`) caught a missing `FEATURES_PAGE_COPY.heading` (fixed) and now passes rendering + axe. Stryker mutation tests not run.
