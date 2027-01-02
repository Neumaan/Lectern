# 23. Make public pages easy to find

Status: ready-for-agent

**What to build** — Search engines and link previews show the right public pages and nothing private.

**Blocked by** — [15 Publish the homepage](15-home.md), [16 Publish the pricing page](16-pricing.md), [17 Build the template pages](17-templates-gallery.md), [18 Build the example pages](18-examples.md), [19 Publish the features page](19-features-page.md), [20 Search help and read related guides](20-help.md), [21 Publish the changelog](21-changelog.md), [22 Prepare the legal pages](22-legal-pages.md)

[Decisions](../decisions.md#round-3-publishing-and-operations) Q49 · [Decisions](../decisions.md#round-5-decisions) Q81–Q84

- [ ] Give each public page a canonical address, title, description, social preview and fitting structured data.
- [ ] Generate the sitemap from pages that are ready. Exclude hidden, workspace, sign-in, checkout, guest and staging pages.
- [ ] A test lists every built page and fails when one is in neither the public list nor the excluded list.

## Comments

2027-01-02 (`feat/phase8-complete`): Implemented `apps/site/src/lib/seo.ts` (canonical URLs, titles, descriptions, OG/Twitter, JSON-LD with `<` escaping, staging `noindex, nofollow`), updated `public-content-routes.ts` sitemap exclusions (`/404`, unpublished legal, empty changelog, empty templates/examples), and added the built-page inventory test in `apps/site/src/e2e/public-pages.e2e.ts` checking every `.html` file in `dist/public-site/` against indexable/excluded routes and `sitemap-0.xml`. Review fixes on `feat/phase8-complete` completed secondary page SEO metadata and expanded `home` and `public-pages` E2E coverage. Verified passing in Vitest (`seo.test.ts`, `public-content-routes.test.ts`) and real-stack Playwright E2E (`public-pages.e2e.ts`). Leaving `ready-for-agent` until tickets 16–20 close.
