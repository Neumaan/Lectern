# Phase 8 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## 37. Phase 8 public website and onboarding

The owner answered Q1–Q71 and Q74–Q92 in grilling rounds 1–6 on 2026-12-30 (grade C) and deferred Q72–Q73. Round 2 settled Q5. Round 3 rejected the pricing calculator and called for a distinctive header and footer. Round 5 confirmed Q56–Q66 and Q68–Q71, and replaced Q55 and Q67. Q88 chose design L in the shared design system colors and replaced Q59. Round 6 approved the final version. Copy, page order and timing values below are configurable launch defaults.

### Positioning and homepage

- **Q1, Q13, Q19.** Present Lectern as an AI workspace for creating and editing **Artifacts**. Lead with the broader promise and demonstrate editable presentations. Only show released **Artifact types** in navigation and creation controls. [Phase 0 scope](../phase-0-scope-and-readiness/decisions.md#31-lectern-product-direction-and-v1-scope)
- **Q2.** Give the marketing pages larger typography, product visuals, deck previews and purposeful motion within the shared [Authorship design system](../../docs/design.md). Honor reduced motion.
- **Q3, Q14.** At launch, **Get started** goes straight to `/sign-up`. Visitors can open pricing separately.
- **Q4, Q6, Q28.** Build the [full public site](spec.md#public-website-and-help). Publish approved content and enable actions when their capabilities work. Before launch, let visitors browse available pages and pricing, explain invitation-only access and offer sign-in. Collect no waitlist addresses. [Phase 6 Q12, Q22–Q23](../phase-6-accounts-and-access/decisions.md#round-2-decisions)
- **Q18.** The desktop header starts with Logo → Product → Templates → Pricing → Resources → Sign in → Get started. Examples remain on the homepage and have their own pages.
- **Q20, Q21.** Start with the hero and signup action, walkthrough, how it works, capabilities, templates, examples, pricing overview, common questions, final signup action and footer, in that order. Let visitors explore a recorded or interactive walkthrough with genuine product visuals. It runs no AI and provides no guest editing. Use only substantiated customer claims.

### Signup and first creation

- **Q15.** Offer both Google and email verification codes through Clerk in Lectern's existing interface. Keep signup minimal, with no questionnaire. [Phase 6 account rules](../phase-6-accounts-and-access/decisions.md#round-1-decisions)
- **Q5, Q16, Q17.** Show plan selection at `/app` after signup. If the visitor chose a **Plan** and interval on pricing, keep that choice, allow changes and recheck the price before checkout. Leaving before purchase keeps the **Account**. When the owner returns without completing a first purchase, resume plan selection. [Phase 7 checkout and orders](../phase-7-billing-and-credits/spec.md#checkout-and-orders)
- **Q10.** The first confirmed subscription opens `/app/create` with a prominent brief field, optional example briefs and skippable guidance. Add upload and template actions when functional. [Phase 7 checkout return](../phase-7-billing-and-credits/spec.md#screens) · [Phase 9 first message](../phase-9-chats-artifacts-and-library/spec.md#phase-work)

Keep the selected offer and template separate from routing. [Phase 5 Q53](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions) always opens `/app` after sign-in. [Phase 6 Q22](../phase-6-accounts-and-access/decisions.md#round-2-decisions) allows only the Clerk invitation ticket on signup. [Phase 7 ticket 31](../phase-7-billing-and-credits/issues/31-show-plans.md) now follows this rule.

### Pricing and configuration

- **Q9, Q22.** Start on monthly billing. For annual billing, show the effective monthly price alongside the actual annual charge and savings. Credits still arrive monthly. Use the tax wording for each price. [Phase 7 plans and prices](../phase-7-billing-and-credits/decisions.md#plans-and-prices)
- **Q23.** Drive the site and onboarding from published **Runtime settings**, including copy, navigation, section order, capability visibility, interval default and the recommended plan. Highlight the selected plan as recommended without claiming popularity. Derive prices, savings and allowances from the current **Billing catalog**. [Phase 7 configuration](../phase-7-billing-and-credits/decisions.md#configuration) · [Settings ownership](../../docs/adr/0011-config-contract-ownership.md)
- **Q24.** Show how many slides each plan's monthly **Credits** can create, with examples of editing costs. Base estimates on [Phase 11](../phase-11-slide-format-and-ai-workflow/spec.md) measurements and the current credit rates. Describe them as estimates because actual usage varies.

### Public content

- **Q7, Q25.** Allow public browsing and an indexable page per original **Template** with slide previews, description, category and **Use this template**. Carry the selection through signup and checkout into creation. Using a template requires **Paid access**. [Phase 10 templates](../phase-10-sources-themes-and-brand-kits/spec.md)
- **Q8.** Give `/examples` individual pages with original work covering business pitches, education, research, sales, reports and personal presentations.
- **Q11.** Host service status independently so incidents and planned maintenance remain visible during a Lectern outage.
- **Q12, Q26, Q27.** Give Starlight help full-text search, categories and related guides. Publish customer-facing features, improvements and fixes in a chronological changelog. Keep reviewed long-form help articles and changelog entries in version control. This is a narrow exception to [Phase 5 D-038](../phase-5-environments-ci-and-staging/decisions.md#d-038--the-site-builds-with-its-settings-snapshot-and-applies-published-settings-after-load). Marketing copy, navigation and interface labels remain runtime settings.

### Round 3 navigation and visual direction

- **Q29, Q30.** Product opens Features, How it works and Examples. Resources opens Help Center, Changelog, Contact Support and Service Status. Make the entries, order and visibility configurable.
- **Q31.** Keep the logo, primary action and menu button in the mobile header. The menu opens a drawer with the remaining links.
- **Q32.** Make the top navigation and footer two of the site's boldest visual moments. Give both an original composition and interaction while keeping links easy to find and use. Group footer links under Product, Resources, Company and Legal. Include configurable social links, copyright and service status. Hide empty groups. [Round 4 design direction](#round-4-marketing-design)
- **Q33.** Signed-in customers see **Open workspace** in place of **Sign in** and **Get started**. Keep the [workspace session on its own host](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions).

### Round 3 pricing and checkout recovery

- **Q34, Q35.** Each plan card shows price, billing frequency, monthly credits, estimated slides per month as a range and a signup action. Show shared features once below the cards. Derive the range from measured costs and the current allowance. Explain how complexity, AI edits and other use affect it.
- **Q36.** Show available **Credit packs**, prices, credits and expiry on public pricing. Explain that buying a pack requires **Paid access**. [Phase 7 purchase rules](../phase-7-billing-and-credits/spec.md#checkout-and-orders)
- **Q37.** Exclude the interactive pricing calculator. Customers can compare slide ranges without entering expected usage.
- **Q38, Q39.** Keep a validated choice of plan, interval and template for 24 hours by default. If a price changes before checkout, disclose the change and require confirmation of the updated terms. A created order keeps its [recorded terms](../phase-7-billing-and-credits/spec.md#checkout-and-orders).
- **Q40, Q41.** On checkout return, check a pending payment through [billing sync](../../docs/adr/0013-billing-syncs-current-state.md). Start after three seconds, increase the delay and stop automatic checks after two minutes. Offer manual refresh and support. The owner may leave. Keep pending status visible in the workspace and billing and prevent duplicate purchases until resolved. Elapsed time alone cannot establish failure.
- **Q42, Q43.** For confirmed failure, explain the verified reason where available and offer **Try again**, **Change plan** and **Contact support**. For abandoned checkout, verify the session before offering **Continue checkout**. If it expired and payment is clear, offer a new checkout at current terms.

### Round 3 creation and guidance

- **Q44.** Center creation on the brief. Show example briefs and available credits. Reveal uploads, links, template selection, language and presentation preferences progressively as capabilities ship.
- **Q45, Q46.** Use contextual explanations and dismissible hints. Save guidance progress to the account across devices and let the owner reopen it.
- **Q47, Q48.** Choosing an example fills the editable brief without submitting it or spending credits. Phase 8 supports composing a brief and exploring guidance. Enable submission when the [chat workflow](../phase-9-chats-artifacts-and-library/spec.md#phase-work) works. Enable [AI generation](../phase-11-slide-format-and-ai-workflow/spec.md#phase-work) when available. Never simulate results.

### Round 3 publishing and operations

- **Q49.** At launch, index approved marketing, template, example, help and changelog pages. Supply canonical URLs, configurable metadata, social previews, structured data and an automatic sitemap. Exclude workspace, authentication, checkout, guest and staging pages from indexing and the sitemap. [Phase 5 hosting](../phase-5-environments-ci-and-staging/decisions.md)
- **Q50.** Automatically rebuild the public site when published changes affect search metadata. Preserve live delivery of published settings during the rebuild. [Phase 5 static HTML and runtime delivery](../phase-5-environments-ci-and-staging/decisions.md#d-038--the-site-builds-with-its-settings-snapshot-and-applies-published-settings-after-load)
- **Q51.** Let authorized staff draft, preview, publish and roll back configurable marketing content through the [existing settings history and audit controls](../phase-4-api-foundation-and-runtime-configuration/decisions.md).
- **Q52.** Combine independent uptime monitoring with manual incident updates. Cover the public site, workspace, API, authentication, AI generation, billing and exports as they become available. Provider selection remains open. [Service communications](../phase-7-billing-and-credits/spec.md#spec-25-transactional-email-and-service-communications)
- **Q53.** Provide a staffed support address, categorized help links and reporting instructions. Leave out a contact form and separate ticketing system. [Phase 14 support](../phase-14-privacy-support-and-analytics/spec.md)
- **Q54.** Require the [Phase 8 acceptance checks](spec.md#phase-8-acceptance-checks), including approved staging payment tests. Later phases verify dependent features when they ship.

### Round 4 marketing design

- **Q55, Q75.** Q75 replaces the award-quality goal in Q55. Make the site elegant and editorial, with the clear structure of a SaaS site and moments that are still surprising. Lectern makes slides, so avoid the loud look of an energy drink brand. Lead with the real product and keep pricing and signup easy to find. Concentrate the boldest effects in the navigation, footer and product demonstration.
- **Q56.** Start with full-width navigation and transition to a compact floating bar on scroll. Use expansive menus with interactive product previews.
- **Q57.** Make the footer interactive with oversized experimental typography, folding or transforming visuals and playful details. Keep links accessible independently of the effects.
- **Q58.** Allow advanced motion, scroll-driven storytelling, interactive graphics and selective 3D effects where they improve the experience. Protect mobile performance, keyboard use and reduced motion. Evaluate libraries separately.
- **Q59, Q88.** Q88 replaces the separate marketing palette in Q59. The public site uses the [Authorship colors](../../docs/design.md#11-palette-rationale-authorship), Albert Sans and the light and dark modes from the shared design system, with one difference: the light page background is white (`#fff`) instead of Paper. It opens in light mode, and visitors can switch to dark. Ink marks people's words and every button, amber appears only on AI marks and blue only on guests. The sample slides and the footer booklet use the violet, slate, orange, green and taupe values from the design system chart set. Slides keep their own theme colors in both modes.
- **Q60.** Prototype three distinct design directions. The owner selects and approves one before production page development. Nine prototypes (A–I) were shown on 2026-12-30 and none was selected. The owner called A–C "not good" and D–F "very awwards style". G–I looked like SaaS but lacked the surprise and the editorial elegance. J–L followed the same day in the Q75 direction. J builds on the owner's own home and pricing screens. The owner chose L (Q88). [Ticket 01](issues/01-choose-design.md) records the choice.

### Round 4 templates and examples

- **Q61.** Search public templates and filter by category, visual style and use case. Configure categories, filters, ordering and featured templates.
- **Q62.** Allow slide-by-slide preview with previous and next controls, thumbnails, keyboard navigation, swipe and fullscreen.
- **Q63.** Public templates and [workspace starter templates](../phase-10-sources-themes-and-brand-kits/spec.md) share one catalog. Configure public visibility and featured placement. Customer-created templates stay private.
- **Q64.** Offer **Create something similar** on individual examples. Carry the editable brief through signup and checkout. The owner must explicitly submit it before AI work can start.

### Round 4 account and creation

- **Q65.** Let the public site learn only whether a valid **Workspace session** exists to choose the header action. Keep identity, account data and session cookies private to the workspace. [Phase 5 host separation](../phase-5-environments-ci-and-staging/decisions.md)
- **Q66.** Explain expired or unavailable choices, keep the remaining valid selections and ask the customer to replace the affected plan or template. Never silently substitute another.
- **Q67, Q77.** Q77 replaces the local draft in Q67. Save one unfinished **Brief** per account on the server for 7 days by default. It survives a refresh, sign-out and a change of device. Delete it on submission or expiry. This keeps the [Phase 6 browser storage rule](../phase-6-accounts-and-access/issues/08-expire-and-sign-out.md) without an exception. Only the first submitted message creates a [durable chat](../phase-9-chats-artifacts-and-library/spec.md#phase-work).
- **Q68.** Returning subscribers open the dashboard with recent work and a prominent creation action. Only the confirmed first subscription automatically opens creation. Keep [expired access rules](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) in force.

### Round 4 staff controls and publishing

- **Q69.** Let authorized staff configure section order and visibility, headlines, calls to action, navigation, footer, featured templates and examples, artwork, motion presets, pricing recommendations, metadata and onboarding guidance. Use validated settings and reusable components. Reject arbitrary scripts and executable HTML. [Settings ownership](../../docs/adr/0011-config-contract-ownership.md)
- **Q70.** Add unpublished desktop, tablet and mobile previews in light and dark appearances alongside the existing settings review and audit history.
- **Q71.** If a metadata rebuild fails, keep serving the last successful static build and applying published runtime settings. Notify authorized staff and offer a retry. [Public settings delivery](../../docs/adr/0010-public-settings-without-postgres.md)

### Round 4 deferred questions

The owner deferred both questions on 2026-12-30. Q11 and Q52 still establish independent hosting, automated monitoring and manual incident updates.

- **Q72.** Choose the monitoring and status page provider later. No provider has been selected.
- **Q73.** Decide later when a detected failure should alert staff, when to announce it publicly and how to communicate incident stages and scheduled maintenance.

### Round 5 decisions

- **Q74.** Confirms Q61–Q71 as written, except Q67.
- **Q75.** Sets the [design direction](#round-4-marketing-design).
- **Q76.** Start the work that needs no design first: remembered choices, checkout recovery, the creation screen, help search, search metadata and staff controls. Only the marketing pages wait for the design.
- **Q77.** Sets how an [unfinished brief](#round-4-account-and-creation) is saved.
- **Q78.** Signed-in customers skip signup on the public site. With a live subscription, **Use this template** opens creation and choosing a plan opens billing. Without one, both open plan selection and keep the choice.
- **Q79.** When a subscriber picks a template while signed out, sign-in still opens `/app`. The dashboard then offers **Continue with this template**.
- **Q80.** Pricing says where Lectern is sold before a visitor signs up, using a country list from **Runtime settings**. Checkout makes the final check. The [buyer countries](../phase-7-billing-and-credits/spec.md#spec-26-launch-markets-pricing-and-finance) are still to be confirmed.
- **Q81.** Build the template and example pages in Phase 8 and keep them hidden until real content exists. Aim for 12 **Starter templates** and 6 **Examples** at launch, one example per Q8 category, all made in Lectern.
- **Q82.** Move the status page check to [Phase 15](../phase-15-launch-readiness/spec.md#phase-work). Hide the Service Status link until the page exists.
- **Q83.** Ship the public site without analytics or a cookie banner. [Phase 14](../phase-14-privacy-support-and-analytics/spec.md#spec-30-launch-analytics) owns analytics and consent.
- **Q84.** Build the terms, privacy and refund pages in Phase 8 and keep them hidden until [Phase 14](../phase-14-privacy-support-and-analytics/spec.md#phase-work) supplies approved text. Public launch is blocked without them.
- **Q85.** Add **Visitor**, **Brief**, **Starter template**, **Example** and **Slide range** to the [glossary](../../GLOSSARY.md).
- **Q86.** The owner confirmed this record and approved writing the [tickets](spec.md#implementation-tickets).
- **Q87.** Prototype three more designs, J–L. The owner supplied two screens as the reference for J and asked for two unique ones.
- **Q88.** Build the public site from design L, recolored from the [design system](../../docs/design.md). One paragraph turns into an outline, slides, a presentation and files as the visitor scrolls. The header becomes a compact bar that tracks those steps, and the footer is a folded booklet of the same slides. [Marketing design](#round-4-marketing-design)

### Round 6 design sign-off

The owner approved the final version of design L on 2026-12-30. The [design spec](marketing-site-spec.md) records it.

- **Q89.** Open the public site in light mode for everyone, even when the device is dark. Put the light and dark switch in the footer and the phone menu, and remember the choice. This is an exception to the [design system's](../../docs/design.md) `system` default. The workspace keeps its own setting.
- **Q90.** Build the homepage with the hand-drawn slides, labelled **Sample deck**. Remake that deck in Lectern and swap it in before public launch. This meets the Q20 rule on genuine product visuals. [Ticket 27](issues/27-real-sample-deck.md)
- **Q91.** Test in three places: the built site in a real browser, the marketing settings contract and the story layout calculation.
- **Q92.** Agents that build the site read the [listed skills](marketing-site-spec.md#skills-to-read-first) first.

**Remembered choices and signed-in state.** These follow [Phase 5 Q25–Q28](../phase-5-environments-ci-and-staging/decisions.md#round-2-decisions) and [Phase 6 Q22](../phase-6-accounts-and-access/decisions.md#round-2-decisions). Cookies stay on their own host. The public site hands a chosen plan, interval, template or example to the workspace host, which validates and remembers it before opening `/sign-up`. The sign-up page reads no new query parameter. The workspace answers the public site only with whether a **Workspace session** is valid.

## Spec 3. Public website and first-run onboarding

[Checkout and first-run guidance · Q6](../../docs/archive/research/early-grilling.md#index-round-1-decisions) · [Approved public pages](../phase-0-scope-and-readiness/decisions.md#31-lectern-product-direction-and-v1-scope) · [D-020](../phase-2-shared-packages/decisions.md#d-020--frontend-frameworks) · [D-024](../phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) · [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) · [D-027](../phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries)
