# Phase 8 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Build the marketing pages from the [approved design spec](marketing-site-spec.md). [Work that needs no design](decisions.md#round-5-decisions) starts first. Build the [full public website](#public-website-and-help), connecting signup, sign-in and checkout. Use the Phase 7 catalog and publish approved content as it becomes available. Before launch, allow browsing and show invitation-only access with sign-in. Clerk controls signup.
2. Extend [Phase 7 checkout return](../phase-7-billing-and-credits/spec.md#screens) with first creation and recovery actions for pending or failed purchases.
3. Open creation with first-run guidance after confirmed payment. Add responsive layout, keyboard and screen-reader behavior, focus and reduced-motion handling to the shared design system. Phase 9 connects the creation screen to durable chats.

## Spec 3. Public website and first-run onboarding

**Depends on.** Specs 2, 4, 5 and the shared UI from spec 15. Phase 9 connects the creation route to spec 7's durable chat workflow.

**Covers.** Implement the V1 public site and connect signup, sign-in, checkout return and first creation. Use the policy and service-status requirements from their owning specs. Keep guidance inside creation after confirmed payment. Give pending or failed payments their own recovery state. [Public website](#public-website-and-help) · [Checkout routes](#access-and-checkout)

[Decisions and sources](decisions.md#spec-3-public-website-and-first-run-onboarding)

**Done when.** A first-time owner can sign up directly from home and choose a plan at `/app`. A visitor who starts from pricing can review or change the selected plan and interval there. A selected public template survives signup and checkout. Confirmed first payment opens creation with guidance. Pending and failed payments remain on checkout return.

**Open or to verify.** Finalize public copy, example content and recovery wording with [spec 26 commercial inputs](../phase-7-billing-and-credits/spec.md#spec-26-launch-markets-pricing-and-finance). The [monitoring provider and incident procedures](decisions.md#round-4-deferred-questions) remain deferred.

### Phase 8 acceptance checks

Use the real stack and approved staging tests for the [Phase 8 gate](../../docs/roadmap.md#phase-8-public-website-and-onboarding). Keep staging invitation-only. Exercise public signup in the approved local environment. [Phase 6 signup](../phase-6-accounts-and-access/decisions.md#round-1-decisions)

- Verify Google and email codes through Clerk. Cover direct signup and pricing-first entry. Check plan, interval and template continuity, price reconfirmation and expiry. Preserve valid choices when another choice becomes unavailable.
- Check that the public header receives only a signed-in flag. Signed-in customers skip signup from template and plan actions. Returning subscribers land on the dashboard, which offers a template they picked while signed out. Verify expired access separately.
- Exercise confirmed, pending, failed and abandoned checkout. Verify the next action in each state, including resuming a valid session and preventing duplicate purchases. Only a confirmed first subscription opens guided creation.
- Search and filter public starters, navigate slide previews and verify that hidden and personal designs remain private. Carry an example brief through signup and checkout. Edit it without submitting, creating a chat or spending credits.
- Recover an unfinished brief on refresh for the same account. Verify recovery after sign-out and on another device, isolation between accounts, and deletion on expiry and on successful submission when available. Dismiss guidance, verify that choice on another device and reopen it.
- Preview unpublished settings on desktop, tablet and mobile in both appearances. Publish and roll back without editing application code. Verify rebuilt metadata. On rebuild failure, verify that the last successful site still applies published settings, staff receive a notice and retry succeeds.
- Check the header, footer, drawer and first purchase journey on desktop and mobile with keyboard, screen reader, visible focus and reduced motion.
- Check public indexing and private exclusions, help search, related articles and support links. Verify that pricing shows the configured countries. Unfinished template, example, legal and status pages must stay out of navigation, the sitemap and search. [Phase 15](../phase-15-launch-readiness/spec.md#phase-work) checks the independent status page.
- Verify that public claims and enabled actions match working capabilities. Check selection continuity in Phase 8 and actual template use in Phase 10. Verify measured slide ranges and generation in Phase 11.

## Implementation tickets

Start with 04, 11, 20, 21 and 22. They need neither the design nor Phase 7. The brief editor in 07 can start alongside them. Completing 07 requires live access checks and the credit balance from Phase 7. Ticket 01 is done, so 14 waits only for 04 and 11. Before any page ticket, read the [design spec](marketing-site-spec.md) and its [skills list](marketing-site-spec.md#skills-to-read-first). A ticket is ready when everything in its last column is done. The status does not grant provider access, dependency approval or permission to edit protected files.

| Ticket | Status | Blocked by |
| --- | --- | --- |
| [01 Choose the marketing design](issues/01-choose-design.md) | done | None |
| [02 Remember a chosen plan through sign-up](issues/02-remember-choices.md) | ready-for-agent | Phase 7 · 31 |
| [03 Choose a plan at /app before the first purchase](issues/03-plan-selection.md) | ready-for-agent | 02, Phase 7 · 04 |
| [04 Show Open workspace to signed-in customers](issues/04-signed-in-flag.md) | ready-for-agent | None |
| [05 Follow a pending payment to its result](issues/05-pending-payment.md) | ready-for-agent | Phase 7 · 32 |
| [06 Recover from a failed or abandoned checkout](issues/06-failed-checkout.md) | ready-for-agent | 05 |
| [07 Write a brief on the creation screen](issues/07-compose-brief.md) | ready-for-agent | Phase 7 tickets 05, 07 and 09 |
| [08 Keep an unfinished brief for seven days](issues/08-save-brief.md) | ready-for-agent | 07 |
| [09 Open creation after the first payment](issues/09-first-run.md) | ready-for-agent | 05, 07 |
| [10 Start work from the dashboard](issues/10-dashboard.md) | ready-for-agent | 02, 07 |
| [11 Publish marketing content as settings](issues/11-marketing-settings.md) | ready-for-agent | None |
| [12 Preview unpublished marketing changes](issues/12-preview-settings.md) | ready-for-agent | 11, 14 |
| [13 Rebuild the site when search details change](issues/13-rebuild-site.md) | ready-for-human | 11 |
| [14 Build the shared header, footer and page frame](issues/14-site-shell.md) | ready-for-agent | 01, 04, 11 |
| [15 Publish the homepage](issues/15-home.md) | ready-for-agent | 14 |
| [16 Publish the pricing page](issues/16-pricing.md) | ready-for-agent | 02, 14, Phase 7 · 02, Phase 7 · 08 |
| [17 Build the template pages](issues/17-templates-gallery.md) | ready-for-agent | 02, 14 |
| [18 Build the example pages](issues/18-examples.md) | ready-for-agent | 02, 07, 14 |
| [19 Publish the features page](issues/19-features-page.md) | ready-for-agent | 14 |
| [20 Search help and read related guides](issues/20-help.md) | ready-for-agent | None |
| [21 Publish the changelog](issues/21-changelog.md) | ready-for-agent | None |
| [22 Prepare the legal pages](issues/22-legal-pages.md) | ready-for-agent | None |
| [23 Make public pages easy to find](issues/23-search-visibility.md) | ready-for-agent | 15, 16, 17, 18, 19, 20, 21, 22 |
| [24 Prove the whole journey offline](issues/24-journey-tests.md) | ready-for-agent | 03, 06, 08, 09, 10, 12, 13, 23 |
| [25 Verify the journey on staging](issues/25-verify-staging.md) | ready-for-human | 24 |
| [26 Verify and record Phase 8 acceptance](issues/26-phase-gate.md) | ready-for-agent | 25 |
| [27 Remake the sample deck in Lectern](issues/27-real-sample-deck.md) | ready-for-agent | 15, Phases 11 to 13 |

## Lectern page map

One inventory for the public website, account flows, signed-in app, guest viewer and staff console. The artifact URL patterns are confirmed. Other listed paths are proposed. **V1** means the page serves an agreed capability. **Proposed** means the separate page or workflow still needs a decision. **Hosted** means a provider owns the screen. [V1 scope](../../docs/product.md#slides-v1-features) · [Spec index](../../docs/archive/original-references/topic-index.md)

**Slides journey** · Home → Get started → Sign up → Choose a plan at `/app` → Checkout → Confirmed first payment → Create at `/app/create`

### Public website and help

The [homepage](decisions.md#positioning-and-homepage) and [navigation](decisions.md#round-3-navigation-and-visual-direction) use published settings. The [design spec](marketing-site-spec.md) covers how they look and move. Pricing is a separate entry point. Use the [billing catalog](decisions.md#pricing-and-configuration) for offers and [slide ranges](decisions.md#round-3-pricing-and-checkout-recovery) once measured. Follow the [content ownership](decisions.md#public-content) and [publishing rules](decisions.md#round-3-publishing-and-operations).

| Page | Proposed path | Scope and status |
|---|---|---|
| Home | `/` | Introduce the AI workspace through presentations. At launch, **Get started** opens `/sign-up`. **V1** |
| Product features | `/features` | Explain AI research, deck creation, editing, sharing and supported outputs. **V1** |
| Public templates | `/templates` | Search and filter the public subset of the [starter catalog](decisions.md#round-4-templates-and-examples) by category, style and use case. **V1** |
| Public template preview | `/templates/:slug` | Indexable interactive slide previews with thumbnails and fullscreen, description, category and **Use this template**. Creation requires paid access. **V1** |
| Use cases and examples | `/examples` | Link to individual original examples with **Create something similar** and an editable brief. **V1** |
| Pricing | `/pricing` | Compare plan cards with monthly credits and slide ranges. Show shared features once and list credit packs separately. Start on monthly billing. Show annual savings, monthly equivalent and full annual charge together. Exclude the pricing calculator. **V1** |
| Help center | `/help` | Search full text or browse categories and related guides for billing, credits, deck creation, exports and sharing. **V1** |
| Help article | `/help/:slug` | Read one guide, with a route to support when more help is needed. **V1** |
| Contact support | `/contact` | Provide the staffed support email, categorized help links and reporting instructions. **V1** |
| Terms | `/legal/terms` | Publish approved service terms and acceptable-use information. **V1** |
| Privacy | `/legal/privacy` | Publish approved privacy information and data request instructions. **V1** |
| Refund and cancellation policy | `/legal/refunds` | Explain subscription cancellation and how to request a purchase refund. **V1** |
| Service status | `/status` | Independently hosted incidents, maintenance notices and updates. Hidden until [Phase 15](../phase-15-launch-readiness/spec.md#phase-work) checks it. **V1** |
| Changelog | `/changelog` | Publish product releases and noteworthy changes. **V1** |

### Access and checkout

| Page or screen | Proposed path | Scope and status |
|---|---|---|
| Sign up | `/sign-up` | Offer both Google and email codes through Clerk. Open `/app` after verification. **V1** |
| Sign in | `/sign-in` | Use Lectern's custom interface for email verification codes or Google sign-in through Clerk. Keep internal destinations private. **V1** |
| Recover access | `/sign-in` | Use the other sign-in method with the same verified email address. [Phase 6 Q3](../phase-6-accounts-and-access/decisions.md#round-1-decisions) **V1** |
| Subscription or top-up checkout | Dodo checkout | Pay for a subscription or credit pack. **Hosted** |
| Checkout return | `/app/billing/checkout/return` | When the first subscription payment is confirmed, open `/app/create`. Keep pending and unsuccessful payments on the return screen with [status checks and recovery actions](decisions.md#round-3-pricing-and-checkout-recovery). Owners can leave and check pending payments in the workspace and billing. **V1** |

### Signed-in workspace

Check the session before resolving private workspace paths. Redirect signed-out visitors to `/sign-in` even for unknown paths. Do not include a return URL or restore a previous destination. Successful sign-in always opens `/app`. For signed-in visitors, use the same generic 404 page for missing and inaccessible resources. [Phase 5 access decisions](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions)

| Page | Proposed path | Scope and status |
|---|---|---|
| Dashboard | `/app` | Show plan selection before the first purchase, including after abandoned checkout. Owners with paid access can start a deck, reopen recent work and reach the library and billing. **V1** |
| Create a deck | `/app/create` | Phase 8 supports [brief composition and guidance](decisions.md#round-3-creation-and-guidance). Phase 9 creates the chat on first submission. Phase 10 connects sources and templates. Phase 11 adds A2UI clarification, outline approval, a credit estimate and live previews in the artifact panel when slide writing begins. **V1** |
| Deck library | `/app/decks` | Search, reopen, rename, duplicate or delete saved decks. Open a saved deck on its artifact route in its originating chat. **V1** |
| Chat | `/:chatId` | Reopen a conversation, select an artifact or manage chat archival. **V1** |
| Chat with artifact | `/:chatId/:artifactId/:contentId` | Reopen the conversation with the selected artifact and its type-specific editor. The Slides editor includes brand controls, Ask Deck, history, preview, sharing and export. Apply the [paid access rules](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) when the owner's subscription expires. **V1** |
| Presenter | Mode in the Slides artifact editor | Full-screen presentation with keyboard navigation. **V1** |
| Templates and themes | `/app/templates` | Browse starter and personal designs, preview them and start a deck from a selection. **V1** |
| Template details | `/app/templates/:templateId` | Review the layouts and locked settings before choosing a template. **Proposed** |
| Brand kits | `/app/brand-kits` | List and open personal brand kits for reuse. **V1** |
| Brand kit editor | `/app/brand-kits/:brandKitId` | Build a reusable kit from logos, colors, typography and visual rules. The create and edit flows use the same screen. **V1** |

### Account and billing

| Page | Proposed path | Scope and status |
|---|---|---|
| Profile | `/app/settings/profile` | Edit the display name, see the avatar, sign-in address and linked methods, and change the sign-in email after a recent sign-in. [Phase 6 Q7, Q19](../phase-6-accounts-and-access/decisions.md#round-1-decisions) **V1** |
| Preferences | `/app/settings/preferences` | Manage deck language, regional formatting and saved personal instructions. **V1** |
| Security settings | `/app/settings/security` | Sign out of all devices. V1 has no session list. [Phase 6 Q30](../phase-6-accounts-and-access/decisions.md#round-2-decisions) **V1** |
| Account data | `/app/settings/data` | Explain and start support-handled account export and deletion requests. **Proposed** |
| Billing overview | `/app/billing` | View the active plan, billing term and access cutoff, return to checkout, or manage and cancel the subscription. **V1** |
| Credits and usage | `/app/billing/credits` | See available and expiring credits, estimate and final charges per action, and buy a credit pack. **V1** |
| Invoices and receipts | `/app/billing/invoices` | Find payments and refunds and download invoices. [Phase 7 Q28](../phase-7-billing-and-credits/decisions.md#screens-email-and-operations) **V1** |

### Artifact routes

`chatId` identifies the artifact's originating conversation. `artifactId` identifies the whole artifact across the [workspace](#signed-in-workspace) and [guest viewer](#guest-sharing). The artifact's saved type key selects its editor or viewer. `contentId` identifies the content to open within the artifact's accessible revision.

| Artifact type | Value of `contentId` | What opens |
|---|---|---|
| Slides | `deckPageId` | The deck at the selected slide. |
| Docs | `docId` | The document. |

Both routes use the same pattern for each enabled [artifact type](../phase-2-shared-packages/spec.md#artifact-types). V1 enables Slides. Docs and the other planned types use the same route structure when enabled.

When the owner approves the outline, assign each planned slide a stable `deckPageId`. The route can then open on a pending slide as writing starts. A retry keeps the same page ID.

If a link points to a removed slide in an accessible deck, open its first available slide and show a brief explanation. The editor and the guest viewer each resolve the slide against the revision they can access.

### Guest sharing

| Page | Proposed path | Scope and status |
|---|---|---|
| Shared artifact viewer | `/:artifactId/:contentId` | Open the published artifact in its type-specific viewer. Guests can comment or download as allowed by the share grant and can report the artifact. Slides also support presenting. Handle password entry and invalid, expired or disabled links on this route. **V1** |

The share grant applies to the whole published artifact identified by `artifactId`. For Slides, `deckPageId` sets the opening slide. The viewer enforces the [link controls](../phase-13-exports-publishing-and-comments/spec.md#link-controls) for guest access.

### Internal admin and support

| Page | Proposed path | Scope and status |
|---|---|---|
| Admin home | `/admin` | Route authorized staff to the tools they can use. **Proposed** |
| Runtime configuration | `/admin/config` | Edit and validate versioned settings for capabilities, plans, quotas, imports, exporters and integrated AI or media providers. **V1** |
| Job operations | `/admin/jobs` | Find and inspect job state and failures through limited, audited access. **Proposed** |
| Job detail | `/admin/jobs/:jobId` | Review an allowed job's stages, attempts and reconciliation state. **Proposed** |
| Billing operations | `/admin/billing` | Find payment, entitlement or credit exceptions and route them to authorized staff. **Proposed** |
| Billing case detail | `/admin/billing/:accountId` | Review scoped payment events and credit history and make authorized, audited corrections. **Proposed** |
| Report queue | `/admin/reports` | Triage reports submitted from shared artifacts. **Proposed** |
| Report detail | `/admin/reports/:reportId` | Review an individual report, record the outcome and apply approved moderation actions. **Proposed** |
| Audit history | `/admin/audit` | Review permitted staff actions and configuration changes. **Proposed** |

### Panels, dialogs and route states

| Parent surface | Shared or embedded screens |
|---|---|
| Create and artifact editor | Source picker and upload progress, A2UI questions, outline review, credit confirmation, generation progress, cancellation and retry, contextual selection tools, speaker notes, charts and tables, Ask Deck, version history and restore, share settings, view analytics and export menu. |
| Library, templates and brand kits | Empty states, search results, preview, rename, duplicate, delete confirmation and saved feedback. |
| Account and billing | Plan and pack selection, cancellation confirmation, payment pending or failed, insufficient credits, expired paid access and support handoff. |
| Guest viewer | Password entry, presentation mode, comments, guest download, report form and invalid, expired or disabled link states. |
| Site, app and admin | Not found, access denied, session expired, offline or reconnecting, and unexpected error. Each surface supplies a recovery action appropriate to its access rules. |

Navigation, route ownership and more detailed screen decisions belong in the [UI and UX spec index](../../docs/archive/original-references/topic-index.md#3-ui-ux-and-frontend-design). Org settings, team management, developer portal, API keys and other deferred product surfaces are tracked in [Outside V1](../../docs/product.md#outside-v1).
