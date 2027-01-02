# 18. Build the example pages

Status: ready-for-agent

**What to build** — A visitor opens a finished sample deck and can start something similar.

**Blocked by** — [02 Remember a chosen plan through sign-up](02-remember-choices.md), [07 Write a brief on the creation screen](07-compose-brief.md), [14 Build the shared header, footer and page frame](14-site-shell.md)

[Decisions](../decisions.md#public-content) Q8 · [Decisions](../decisions.md#round-4-templates-and-examples) Q64 · [Decisions](../decisions.md#round-5-decisions) Q81 · [Design spec](../marketing-site-spec.md)

- [ ] Build `/examples` and one page per **Example**. Keep them hidden until real decks exist.
- [ ] **Create something similar** carries the example through sign-up and checkout and fills an editable **Brief**. It submits nothing and spends nothing.
- [ ] An unknown or removed example is explained, and the other choices are kept.

## Comments

2027-01-02 (`feat/phase8-complete`): Built `/examples` and `/examples/[slug]` (`apps/site/src/routes/examples/**`, `SlideDeckPreview.astro`, `EmptyCatalogState.astro`, `examples-catalog.ts`, `templates-client.ts`). Q8 categories, editable brief preview, graceful unknown/removed example notice without silent substitution (unit-tested in `examples-catalog.test.ts` and `templates-client.test.ts`). Review fixes on `feat/phase8-complete` added `templates-client` error reporting, copy extraction, secondary page SEO metadata, and `public-pages` E2E coverage. Kept hidden (`noindex, nofollow`, excluded from nav & sitemap) while `PRODUCTION_EXAMPLES` is empty until real decks exist. Leaving `ready-for-agent` until Ticket 02/07 handoff and real decks.
