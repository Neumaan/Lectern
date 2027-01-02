# 15. Publish the homepage

Status: done

**What to build** — A visitor understands Lectern from the homepage and can go straight to sign-up.

**Blocked by** — [14 Build the shared header, footer and page frame](14-site-shell.md)

[Decisions](../decisions.md#positioning-and-homepage) · [Decisions](../decisions.md#round-4-marketing-design) Q55–Q58, Q75, Q88–Q92 · [Design spec](../marketing-site-spec.md)

- [x] Build the ten sections in their settings order. **Get started** opens `/sign-up`.
- [x] The product demonstration runs no AI and carries the **Sample deck** label.
- [x] The story layout is tested on its own at three screen sizes. Without JavaScript, with reduced motion or on a short screen, the steps are ordinary sections.
- [x] Fix audit items 2, 3, 7 to 9 and 12.
- [x] Before launch, explain invitation-only access and offer sign-in. Collect no addresses.
- [x] Show no testimonials, customer numbers or unreleased **Artifact types**.

## Comments

2027-01-02 (`feat/phase8-complete`): Built `apps/site/src/routes/home.astro` (replacing deleted `src/content/docs/index.mdx`) with `HomeStory.astro`, `HomeHeroCard.astro`, `HomeStorySlideArt.astro`, `HomeCapabilities.astro`, `HomePricing.astro`, `HomeFaq.astro`, `home-copy.ts`, `sample-deck.ts` (+ `sample-deck-art.ts`), `story-layout.ts` (+ `story-layout-math.ts`, `story-layout-brief.ts`, `story-layout-phrases.ts`, `story-layout-slides.ts`), and `story-view.ts` (+ `story-view-dom.ts`). Review fixes on `feat/phase8-complete` handled section reorder and standalone walkthrough rendering plus live marketing settings refresh. Verified via unit tests across `360x800`, `768x1024`, and `1440x900` viewports, `RuntimeHead.test.mjs` (10/10), `template-copy.test.ts` (43/43), and real-stack Playwright E2E (`home.e2e.ts`: step nav + return to brief, still mode under reduced motion / no-JS / 844x390 landscape, axe in light & dark, authorship colors, theme dial independence). Stryker mutation tests not run.
