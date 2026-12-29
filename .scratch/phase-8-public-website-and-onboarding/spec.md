# Phase 8 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Build the Astro home, pricing and help pages, and connect signup, sign-in and checkout. Use the catalog from Phase 7 and link approved policies as they become available. Keep public signup closed until the launch review.
2. Implement checkout return for confirmed, pending and failed payment. Show the relevant recovery action for pending or failed purchases.
3. Open creation with first-run guidance after confirmed payment. Add responsive layout, keyboard and screen-reader behavior, focus and reduced-motion handling to the shared design system. Phase 9 connects the creation screen to durable chats.

## Spec 3. Public website and first-run onboarding

**Depends on.** Specs 2, 4, 5 and the shared UI from spec 15. Phase 9 connects the creation route to spec 7's durable chat workflow.

**Covers.** Implement the V1 public site and connect signup, sign-in, checkout return and first creation. Use the policy and service-status requirements from their owning specs. Keep guidance inside creation after confirmed payment. Give pending or failed payments their own recovery state. [Public website](#public-website-and-help) · [Checkout routes](#access-and-checkout)

[Decisions and sources](decisions.md#spec-3-public-website-and-first-run-onboarding)

**Done when.** A first-time owner can follow the pricing and checkout path. Confirmed payment opens creation with guidance. Pending and failed payments remain on checkout return.

**Open or to verify.** Finalize public page copy, example content and the exact navigation and recovery text with the commercial inputs from spec 26.

## Lectern page map

One inventory for the public website, account flows, signed-in app, guest viewer and staff console. The artifact URL patterns are confirmed. Other listed paths are proposed. **V1** means the page serves an agreed capability. **Proposed** means the separate page or workflow still needs a decision. **Hosted** means a provider owns the screen. [V1 scope](../../docs/product.md#slides-v1-features) · [Spec index](../../docs/archive/original-references/topic-index.md)

**Slides journey** · Home → Pricing → Sign up → Checkout → Create in chat → Open the artifact → Present, export or share

### Public website and help

| Page | Proposed path | Scope and status |
|---|---|---|
| Home | `/` | Explain the product and direct visitors to pricing, signup and sign-in. **V1** |
| Product features | `/features` | Explain AI research, deck creation, editing, sharing and supported outputs. **V1** |
| Public templates | `/templates` | Browse public template examples and continue to the app to use one. **V1** |
| Public template preview | `/templates/:slug` | Preview a template with examples and a link into the app. **V1** |
| Use cases and examples | Path to specify | Show presentation use cases and examples. **V1** |
| Pricing | `/pricing` | Compare the three plans, monthly and annual billing, usage allowances and top-ups. **V1** |
| Help center | `/help` | Find help for billing, credits, deck creation, exports and sharing. **V1** |
| Help article | `/help/:slug` | Read one guide, with a route to support when more help is needed. **V1** |
| Contact support | `/contact` | Provide the staffed support email and request instructions. **V1** |
| Terms | `/legal/terms` | Publish approved service terms and acceptable-use information. **V1** |
| Privacy | `/legal/privacy` | Publish approved privacy information and data request instructions. **V1** |
| Refund and cancellation policy | `/legal/refunds` | Explain subscription cancellation and how to request a purchase refund. **V1** |
| Service status | `/status` | Current incidents, planned maintenance and status updates. Hosting remains open. **V1** |
| Changelog | `/changelog` | Publish product releases and noteworthy changes. **V1** |

### Access and checkout

| Page or screen | Proposed path | Scope and status |
|---|---|---|
| Sign up | `/sign-up` | Create an account using email or Google. **V1** |
| Sign in | `/sign-in` | Use Lectern's custom interface for email verification codes or Google sign-in through Clerk. Keep internal destinations private. **V1** |
| Recover access | Clerk flow | Complete applicable account recovery steps. **Hosted** |
| Subscription or top-up checkout | Dodo checkout | Pay for a subscription or credit pack. **Hosted** |
| Checkout return | `/app/billing/checkout/return` | When the first subscription payment is confirmed, open `/app/create`. Keep pending and unsuccessful payments on the return screen and offer the appropriate recovery action. **V1** |

### Signed-in workspace

Check the session before resolving private workspace paths. Redirect signed-out visitors to `/sign-in` even for unknown paths. Do not include a return URL or restore a previous destination. Successful sign-in always opens `/app`. For signed-in visitors, use the same generic 404 page for missing and inaccessible resources. [Phase 5 access decisions](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions)

| Page | Proposed path | Scope and status |
|---|---|---|
| Dashboard | `/app` | Start a deck, reopen recent work and reach the library and billing. **V1** |
| Create a deck | `/app/create` | Guide new owners toward a first brief, upload or template. Create the chat on its first submitted message. Provide A2UI clarification, outline approval and a credit estimate. Open the artifact panel when slide writing begins and show live stages and previews. **V1** |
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
