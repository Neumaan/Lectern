# 17. Build the template pages

Status: ready-for-agent

**What to build** — A visitor can search starter templates, page through their slides and choose one.

**Blocked by** — [02 Remember a chosen plan through sign-up](02-remember-choices.md), [14 Build the shared header, footer and page frame](14-site-shell.md)

[Decisions](../decisions.md#public-content) Q7, Q25 · [Decisions](../decisions.md#round-4-templates-and-examples) Q61–Q63 · [Decisions](../decisions.md#round-5-decisions) Q81 · [Design spec](../marketing-site-spec.md)

- [ ] Build `/templates` with search and category, style and use-case filters, and one page per **Starter template** with previews, thumbnails, keys, swipe and full screen.
- [ ] Phase 10 owns the catalog. Until it exists, test with approved fixtures and keep the pages out of menus, search engines and the sitemap.
- [ ] Customer templates can never appear. A test proves it.
- [ ] **Use this template** remembers the choice through sign-up and checkout.

## Comments

2027-01-02 (`feat/phase8-complete`): Built `/templates` and `/templates/[slug]` (`apps/site/src/routes/templates/**`, `SlideDeckPreview.astro`, `EmptyCatalogState.astro`, `templates-catalog.ts`, `templates-client.ts`, `styles/templates.css`, `styles/slide-preview.css`). Strict `ownerType === "catalog" && visibility === "public"` filter prevents customer/private templates from ever appearing (unit-tested in `templates-catalog.test.ts`). Search/filters, slide stepping, keyboard, swipe, and fullscreen verified in `templates-client.test.ts`. Review fixes on `feat/phase8-complete` added `templates-client` error reporting, copy extraction, secondary page SEO metadata, and `public-pages` E2E coverage. Kept hidden (`noindex, nofollow`, excluded from nav & sitemap) while `PRODUCTION_TEMPLATES` is empty until Phase 10. Leaving `ready-for-agent` until Ticket 02 handoff and Phase 10 catalog.
