# 16. Publish the pricing page

Status: ready-for-agent

**What to build** — A visitor compares plans, sees what is charged and starts with the plan they want.

**Blocked by** — [02 Remember a chosen plan through sign-up](02-remember-choices.md), [14 Build the shared header, footer and page frame](14-site-shell.md), [Phase 7 · 02 Publish plans, packs and credit rules as settings](../../phase-7-billing-and-credits/issues/02-publish-billing-catalog.md), [Phase 7 · 08 Buy a credit pack](../../phase-7-billing-and-credits/issues/08-buy-credit-pack.md)

[Decisions](../decisions.md#pricing-and-configuration) Q9, Q22–Q24 · [Decisions](../decisions.md#round-3-pricing-and-checkout-recovery) Q34–Q37 · [Decisions](../decisions.md#round-5-decisions) Q80 · [Design spec](../marketing-site-spec.md)

- [ ] Show plan cards from the published catalog, starting on monthly billing. For annual, show the monthly equivalent, the full charge and the saving together, with each price’s tax wording.
- [ ] Highlight the recommended plan from settings. Show shared features once and list **Credit packs** with their expiry and the need for **Paid access**.
- [ ] Hide the **Slide range** until Phase 11 supplies measured costs. No calculator and no invented numbers.
- [ ] Show where Lectern is sold from the country list. Checkout makes the final check.
- [ ] No product ID, provider cost or margin reaches the page.

## Comments

2027-01-02 (`feat/phase8-complete`): Built `/pricing` (`apps/site/src/routes/pricing.astro`, `pricing-page.ts`, `pricing-client.ts`, `styles/pricing.css`). Monthly/annual toggle, annual monthly equivalent + full charge + savings, tax wording, recommended plan highlight, shared features once, credit packs with expiry and Paid access note, country list, and NO slide range / calculator / product IDs / internal costs. Review fixes on `feat/phase8-complete` disabled paused-sales buttons and completed secondary page SEO metadata. Verified with unit tests (`pricing-page.test.ts`, `pricing-client.test.ts`) and real-stack Playwright E2E including axe (`public-pages.e2e.ts`; fixed inactive toggle contrast). Leaving `ready-for-agent` until Ticket 02 / Phase 7 billing catalog handoff merges.
