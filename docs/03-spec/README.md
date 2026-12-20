# Commercial Slides SaaS specification index

Use this index to plan the specifications for building, launching and running Slides as a self-service SaaS. **Documented** means a decision or spec covers the stated topic. **Partial** means some decisions or implementation details remain open. **To specify** means the topic still needs a spec. The feature inventory defines release scope, and the verification spec records implementation evidence. [V1 feature inventory](../feature.md) · [Verification](testing.md) · [Glossary](../../GLOSSARY.md) · [Graded decisions](../01-decisions/README.md)

The [V1 specification plan](spec-plan.md) maps all 30 specifications to 16 ordered build phases, with a gate for each phase. The [Phase 1 spec](phase-1-monorepo-and-quality-baseline.md) describes the baseline, available commands and pending work. The [scaffold spec](first-working-scaffold.md) covers the full scaffold through Phase 5.

## Build workflow and gates

Run phases 0–15 in order. Record the revision, environment and evidence for each gate before moving to the next phase. Provider setup, legal review, design preparation and email copy can progress ahead of their implementation phases. The plan has the ordered tasks and spec dependencies. [Build workflow](spec-plan.md#build-workflow) · [Specification index](spec-plan.md#specification-index)

| Phase | Work | Gate summary |
|---:|---|---|
| 0 | [Scope and provider readiness](spec-plan.md#phase-0-decide-scope-and-prepare-provider-access) | Agree V1 scope and the draft test catalog. Assign a provider owner and access deadline, and record approved alternatives when a sandbox is unavailable. |
| 1 | [Runnable monorepo](spec-plan.md#phase-1-monorepo-and-quality-baseline) | A frozen clean checkout builds and starts Astro/Starlight, Vite/React and Fastify. Smoke tests reach all three entry points and the pull request that completes Phase 1 passes the full quality gate. |
| 2 | [Shared packages](spec-plan.md#phase-2-shared-packages) · [Implementation spec](../../.scratch/phase-2-shared-packages/spec.md) | A typed browser-to-API request succeeds. Invalid requests return the shared error shape, and missing required config blocks startup without exposing secrets. The app shells share the Authorship design foundation. |
| 3 | [Database and storage](spec-plan.md#phase-3-database-and-storage) | An empty database migrates cleanly. Application-role tests prove isolation for tenant reads and writes and reject stale versioned updates. |
| 4 | [API and runtime config](spec-plan.md#phase-4-api-foundation-and-runtime-configuration) | Prove input validation, webhook replay, reconnect, config publication and rollback. Retain the recorded config version after rollback. |
| 5 | [Staging scaffold](spec-plan.md#phase-5-environments-ci-and-staging-skeleton) | On one revision, prove local startup, the typed API, tenant isolation, CI, Cloudflare and Render deployment, and rollback. Liveness leaves Neon idle. |
| 6 | [Accounts and access](spec-plan.md#phase-6-accounts-access-and-security-baseline) | Verify email and Google sign-in, recovery and persistent preferences. Expired sessions and unprivileged staff requests are denied. |
| 7 | [Billing, credits and email](spec-plan.md#phase-7-billing-credit-wallet-and-transactional-email) | A provider-approved test payment grants access and credits once. Concurrent settlement produces exact balances and ledger entries, and each notice has one sender. |
| 8 | [Website and onboarding](spec-plan.md#phase-8-public-website-and-onboarding) | Confirmed first checkout opens guided creation. Pending and failed payments stay on the checkout return screen. |
| 9 | [Chats and library](spec-plan.md#phase-9-chats-artifacts-and-library) | Chats reopen with or without artifacts. Archival preserves library access, deletion follows the lifecycle, and duplicates are private and independent. |
| 10 | [Sources, themes and brand kits](spec-plan.md#phase-10-sources-themes-and-brand-kits) | Representative inputs produce traceable evidence. Verify invalid inputs, temporary copy cleanup, and detection of conflicting template and brand locks. |
| 11 | [Slide contract and generation](spec-plan.md#phase-11-slide-format-and-ai-workflow) | Implement spec 12a before slide writing. On staging, verify A2UI, outline and credit approval, live previews, cancellation, reconnect and restart recovery. |
| 12 | [Editor and fidelity](spec-plan.md#phase-12-editor-presenter-and-fidelity) | Edit, reload, undo and present on phone, tablet and desktop. Spec 12b fixtures catch layout regressions and preserve verified values. |
| 13 | [First product milestone](spec-plan.md#phase-13-exports-publishing-and-guest-comments) | Run the paid journey in staging from signup and test payment through generation, editing, all exports, and guest viewing and commenting. Verify offline HTML and share expiry and revocation. |
| 14 | [Privacy, support, policies and analytics](spec-plan.md#phase-14-privacy-support-policies-and-analytics) | Trace a test data request and guest report. Verify policies match the operating flows and metrics are recorded once. |
| 15 | [Launch approval](spec-plan.md#phase-15-capacity-monitoring-acceptance-and-launch) | Verify iPhone Safari, Android Chrome and current desktop Chrome, Edge, Firefox and Safari. Prove security, rollback and database restore on the release candidate before approving public signup. |

The scaffold is complete after Phase 5. Phase 13 is the first product milestone. Phase 15 is the release decision. [Scaffold spec](first-working-scaffold.md) · [Launch exit criteria](spec-plan.md#launch-exit-criteria)

## 1. Product strategy and commercial foundations

| Spec topic | Scope | Coverage |
|---|---|---|
| Product definition and release boundaries | Lectern product direction, launch audience, brief-to-deck outcome, paid access, artifact vocabulary and release boundaries | Partial · [Spec 2](spec-plan.md#spec-2-v1-scope-and-positioning) · [Product scope](product.md#scope) · [Artifact types](artifact-types.md) |
| Customer research and positioning | Buyer segments, common presentation jobs, alternatives, willingness to pay, positioning and validation | Partial · [Commercial launch decisions](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) |
| Business setup and launch markets | Seller identity, domains, launch regions and currencies, Dodo's merchant-of-record role, bookkeeping and risk ownership, and a draft test catalog before final launch prices | To specify · [Spec 26](spec-plan.md#spec-26-launch-markets-pricing-and-finance) |
| Pricing strategy and unit economics | Cost per deck and AI action, price and allowance targets, gross margin and capacity assumptions | Partial · [Billing](../01-decisions/D-025-billing.md) · [Launch metrics](product.md#launch-support-and-metrics) |
| Roadmap and release ownership | Phase gates and dependencies, revision and environment evidence, provider readiness owners, release decisions and change control | Partial · [Build and verification order](tech-stack.md#b13-verification-and-build-order) · [Supplied build plan](references/FINAL.md) · [Build workflow](spec-plan.md#build-workflow) |

## 2. Public website, discovery and onboarding

| Spec topic | Scope | Coverage |
|---|---|---|
| Brand and site structure | Public name, visual identity, domains, home, product pages, navigation and calls to action | Partial · [Product identity](../01-decisions/D-001-product-name.md) · [Frontend surfaces](../01-decisions/D-020-frontend-frameworks.md) |
| Pricing and plan comparison | Monthly and annual pricing, tier comparison, allowance and expiry disclosures, and route to checkout | Partial · [Billing](../01-decisions/D-025-billing.md) |
| Public content and discovery | Template browsing, examples, use-case pages, help content, search metadata and social previews | V1 page scope agreed. Content and discovery requirements remain open. [Page map](page-map.md#public-website-and-help) |
| Public site launch and distribution | Launch materials, content channels, acquisition campaigns and attribution | To specify |
| New-customer onboarding | Sign-up and checkout, guided creation after confirmed first payment, and recovery on checkout return for pending or failed payments. The first submitted message starts the durable chat | Partial · [Checkout and onboarding](page-map.md#access-and-checkout) · [Public launch rehearsal](testing.md#public-launch-rehearsal) · [Spec 3](spec-plan.md#spec-3-public-website-and-first-run-onboarding) |

## 3. UI, UX and frontend design

| Spec topic | Scope | Coverage |
|---|---|---|
| Information architecture and screen inventory | Routes, layouts and navigation for marketing, signup, checkout, dashboard, deck library, chat and artifact, editor, brand kit, settings, billing, guest viewer and internal admin | Partial · [SaaS page map](page-map.md) · [Frontend apps](../01-decisions/D-020-frontend-frameworks.md) · [Artifact routes](page-map.md#artifact-routes) |
| User journeys and interaction design | Journey maps, wireframes and prototypes for first deck, returning owner, editing, export, presenting, sharing and guest feedback | Partial · [Product workflows](product.md) · [Launch rehearsal](testing.md#public-launch-rehearsal) |
| Visual foundations and design tokens | App typography, color, spacing, elevation, icons, motion, theme behavior and the boundary between app themes and deck brand kits | Partial · [Design tokens](../design.md) · [UI libraries](../01-decisions/D-027-editor-and-ui-libraries.md) · [Deck themes and brand kits](product.md#creating-a-deck) |
| Shared components and patterns | Shared visual tokens and base controls from Phase 2, extended through menus, tooltips, dialogs, drawers, tabs, toasts and tables. Cover focus, reduced motion, variants and component documentation | Partial · [Shared UI decision](../01-decisions/D-027-editor-and-ui-libraries.md) · [Spec 15](spec-plan.md#spec-15-design-system-and-accessibility) |
| Responsive layouts and input modes | Screen-size layouts, panel and toolbar behavior, dense controls, touch targets, gestures, pointer, keyboard shortcuts and supported browsers | Partial · [Responsive editor](product.md#artifact-controls-and-slide-editing) · [Direct manipulation](../01-decisions/D-027-editor-and-ui-libraries.md) · [Launch browsers](testing.md#launch-browsers) |
| Screen and component states | Loading, skeletons, empty results, validation, pending and success feedback, degraded or disconnected state, retry, stale revisions and access expiry | Partial · [Job states](../01-decisions/D-026-jobs-and-progress.md) · [Version conflicts](data-model.md) · [Paid access](../01-decisions/D-025-billing.md) |
| Chat and artifact interaction | Prompt composer, uploads, A2UI forms, editable outline, credit approval, streamed stage feedback, source references and responsive artifact handoff | Partial · [Deck creation](product.md#creating-a-deck) · [Streaming and progress](../01-decisions/D-026-jobs-and-progress.md) |
| Editor and presenter interaction | Canvas fit and zoom, thumbnails, toolbars, object selection, property controls, drag and resize, save and undo feedback, presenter and guest navigation | Partial · [Editor interactions](../01-decisions/D-027-editor-and-ui-libraries.md) · [Presentation](product.md#artifact-controls-and-slide-editing) |
| Accessibility and localization | Keyboard and screen reader behavior, focus, contrast, live announcements, reduced motion, app and deck locales, font fallback and right-to-left readiness | Partial · [Responsive editor](product.md#artifact-controls-and-slide-editing) · [Language scope](product.md#scope) |
| UX copy and content design | Labels, tooltips, validation and recovery copy, destructive action confirmation, notices, credit and sharing disclosures and consistent terms | Partial · [Glossary](../../GLOSSARY.md) · [Billing](../01-decisions/D-025-billing.md) |
| Frontend routing, state and performance | Route guards, artifact and page lookup, pending or removed pages, root-level route dispatch, query cache, invalidation, local editor and server state, performance budgets, virtualization and asset loading | Partial · [Artifact routes](page-map.md#artifact-routes) · [Editor and state libraries](../01-decisions/D-027-editor-and-ui-libraries.md) · [Frontend architecture](architecture.md#frontends) |
| Design handoff and UI acceptance | Screen, component and state inventory, responsive and visual baselines, accessibility checks and usability review | Partial · [UI quality catalog review](tech-stack.md#d-review-of-the-supplied-saas-stack-catalog) · [Creation and editing checks](testing.md#slides-creation-and-editing-checks) |

## 4. Accounts, access and customer settings

| Spec topic | Scope | Coverage |
|---|---|---|
| Signup and identity | Public signup, email and Google sign-in through Clerk, and mapping provider identity to the internal user and tenant | Documented · [Auth adapter](../01-decisions/D-024-auth-adapter.md) · [Spec 4](spec-plan.md#spec-4-accounts-settings-and-access) |
| Account lifecycle and recovery | Verification, sign-in failures, password and account recovery where applicable, session expiry and session management | Partial · [Auth adapter](../01-decisions/D-024-auth-adapter.md) |
| Account settings and preferences | Profile, locale, saved instructions, notifications and account closure entry points | Partial · [Creation preferences](product.md#creating-a-deck) · [Localization settings](config-reference.md) |
| Permissions and account isolation | Owner, guest and internal roles, object access, tenant boundaries and entitlement checks. Check staff permissions server-side and require stronger authentication for privileged access | Partial · [Sharing](sharing-comments.md) · [Security](security.md) · [Persistence](../01-decisions/D-023-persistence-and-storage.md) |
| Account closure and data requests | Customer data export, deletion, account state changes, verification and support handling | Partial · [Launch support](product.md#launch-support-and-metrics) |

## 5. Checkout, subscriptions, credits and finance

| Spec topic | Scope | Coverage |
|---|---|---|
| Plans and entitlements | Three paid tiers with shared features and different allowances. Annual billing costs less than twelve monthly payments and still grants credits monthly | Partial · [Billing](../01-decisions/D-025-billing.md) · [Open V1 choices](../feature.md#v1-details-still-open) · [Spec 5](spec-plan.md#spec-5-plans-subscriptions-and-checkout) |
| Checkout, payment and receipts | Provider-approved test payment, verified entitlement and credit grant, checkout return and failure recovery, payment method management, invoices, receipts and billing history | Partial · [Billing](../01-decisions/D-025-billing.md) |
| Subscription lifecycle | Upgrades, downgrades, proration, renewals, failed payments and retries, cancellation and resubscription. Expired owners can view or delete saved decks and revoke guest access. Editing, owner downloads, exporting, publishing updates and AI actions require active paid access | Partial · [Billing](../01-decisions/D-025-billing.md) |
| Credit wallet and usage history | Estimates, approvals, holds, available balance, charge history, purchased pack expiry and settlement. Use confirmed usage when available and the approved estimate where the billing decision calls for it | Partial · [Billing and metering](../01-decisions/D-025-billing.md) · [Access and billing checks](testing.md#access-and-billing-checks) · [Spec 6](spec-plan.md#spec-6-credit-wallet-and-settlement) |
| Refunds, chargebacks and disputes | Purchase refund policy, escalation, payment disputes and effects on access and credits | Partial · [Billing](../01-decisions/D-025-billing.md) |
| Billing reliability and reconciliation | Raw-body signature verification, duplicate and out-of-order events, exactly-once entitlements and ledger settlement. Release the hold after failed work with no cost. Use the approved estimate for failed work with known cost but missing usage. Late usage leaves the finalized charge unchanged. Record exceptions and audited adjustments | Partial · [Internal API contract](../01-decisions/D-022-api-contract.md) · [Billing](../01-decisions/D-025-billing.md) |
| Merchant and finance operations | Merchant responsibilities, market and currency handling, tax and invoice responsibilities, payouts, bookkeeping and revenue reporting | Partial · [Merchant-of-record decision](../01-decisions/D-025-billing.md#decision) |

## 6. Slides authoring and the deck lifecycle

| Spec topic | Scope | Coverage |
|---|---|---|
| Deck library and lifecycle | Create, find, reopen, rename, duplicate and delete decks, with version history and recovery | Partial · [Library and editor](product.md#artifact-controls-and-slide-editing) · [Data model](data-model.md) |
| Chat and artifact lifecycle | Persist chats from the first message, reopen artifacts in their originating chat, keep library access after archival and enforce the deletion lifecycle. Duplicate editable content into a new chat with fresh artifact and page IDs and private independent history | Documented · [Data model](data-model.md#graded-rules) · [Workspace routes](page-map.md#signed-in-workspace) · [Spec 7](spec-plan.md#spec-7-chat-artifacts-and-deck-library) |
| Chat, outline and control of generation | Brief, A2UI clarification, source research and editable outline within the paid plan's limits. Require owner approval of the credit estimate before writing slides | Documented · [Creating a deck](product.md#creating-a-deck) · [Supplied deck planning design](references/SLIDES.md#2-from-user-prompt-to-deck-plan) |
| Source intake and extraction | Briefs, pasted text, uploads and URLs, configured limits, Xberg PDF ingestion, DocConv screenshot OCR, CSV and caption intake, and defined unsupported or unreadable states. Distinguish PPTX extraction, themes and editable import | Partial · [Import catalog](import-export.md#import) · [Converter contract](../01-decisions/D-016-converter-contract.md) · [Spec 8](spec-plan.md#spec-8-source-intake-research-and-citations) |
| Research, citations and source accuracy | Multi-source synthesis, conflicts, claim citations, source locations, slide citations in guest views and downloads, figures and editable chart values | Partial · [Research workflow](product.md#creating-a-deck) · [Guest citation visibility](sharing-comments.md#publishing) · [Recovered assets and chart data](import-export.md#recovered-assets-and-chart-data) |
| Themes, templates and brand kits | Creative and Template flows, starter designs, reusable brand rules and template filling. Detect conflicting locks during intake and resolve them through A2UI before generation | Partial · [Creating a deck](product.md#creating-a-deck) · [Spec 9](spec-plan.md#spec-9-themes-templates-and-brand-kits) |
| AI workflows and media | Model and provider selection, image sourcing, asset licensing, AI operation limits and generation stages | Partial · [AI and media adapters](../01-decisions/D-033-ai-and-media-adapters.md) |
| Live progress and recovery | Actual activity and previews over the Vercel AI SDK stream, stable page IDs and config versions on retry, cancellation, reconnect and controlled restart recovery | Documented · [Jobs and progress](../01-decisions/D-026-jobs-and-progress.md) · [Spec 10](spec-plan.md#spec-10-ai-workflow-and-job-recovery) |
| Responsive editor and AI revision | Slide objects, direct manipulation, contextual tools, Ask Deck, single-slide AI insertion, scoped revisions, autosave, stale-write handling, version restore and one undo per AI revision | Partial · [Editor decisions](../01-decisions/D-027-editor-and-ui-libraries.md) · [Product editor](product.md#artifact-controls-and-slide-editing) · [Spec 11](spec-plan.md#spec-11-slides-editor-ai-revisions-and-presenter) |
| Deck quality and fidelity | Slide validation and repairs, export fallbacks, fonts, asset fidelity and chart verification | Partial · [Slide format and checks](../01-decisions/D-017-slide-format.md) · [Export checks](testing.md#slides-creation-and-editing-checks) · [Supplied layout and review design](references/SLIDES.md#6-preview-review-and-ai-revisions) |
| Presenting and guest sharing | Presenter, one active share grant, whole-revision publication, manual updates by default and opt-in Live updates for saved edits. Cover permissions, passwords, same-link reactivation, expiry and revocation. Existing grants survive paid access expiry. Guests see written citations. Notes, chats and source uploads stay private. Cover comment history, live comments with polling fallback and opt-in aggregate views | Partial · [Sharing and comments](sharing-comments.md) · [Published snapshots](../01-decisions/D-035-share-analytics-implementation.md) · [Spec 14](spec-plan.md#spec-14-publishing-sharing-and-guest-comments) |
| Downloads and portability | Editable PPTX, deck PDF, per-slide PNG and standalone offline HTML. Enforce owner and guest download permissions, use the selected saved revision for owner exports and the published revision for guest downloads, and identify whole-slide image fallbacks | Partial · [Export catalog](import-export.md#export) · [PowerPoint export](../01-decisions/D-028-pptx-exporter.md) · [PDF export](../01-decisions/D-029-pdf-export.md) · [Supplied PPTX export design](references/SLIDES.md#powerpoint-export-in-detail) · [Spec 13](spec-plan.md#spec-13-exports-and-downloads) |

## 7. Trust, privacy, legal and security

| Spec topic | Scope | Coverage |
|---|---|---|
| Customer-facing policies | Approved terms, privacy, refunds, cancellation, acceptable use and content rights. Link approved disclosures from signup and checkout and verify they match the launch workflows | Partial · [Refund handling](../01-decisions/D-025-billing.md#consequences) · [Product security decisions](security.md) · [Spec 27](spec-plan.md#spec-27-customer-policies-and-launch-review) |
| Market and compliance review | Regional requirements, policy ownership, applicable legal review, vendor agreements and enterprise assurances | To specify |
| Data inventory and lifecycle | Uploaded and generated content, revisions, published copies, logs, analytics and backup expiry. Keep referenced originals private, delete temporary copies after 24 hours, and decide retention after the last reference | Partial · [Storage](../01-decisions/D-023-persistence-and-storage.md) · [Source processing](import-export.md#pdf-and-screenshot-ingestion) · [Spec 23](spec-plan.md#spec-23-data-privacy-retention-and-account-requests) |
| Privacy controls and vendor data use | Tracking choices, telemetry redaction, provider retention, customer content use and consent where applicable | Partial · [Observability and AI telemetry](../01-decisions/D-031-observability-and-email.md) |
| Application security | Tenant isolation, server-side authorization, secrets, rate limiting, safe uploads and URLs, audit access and validation. Establish controls early and verify access, moderation and incident readiness before launch | Partial · [Security rules](security.md) · [HTTP boundary](../01-decisions/D-022-api-contract.md) · [Spec 22](spec-plan.md#spec-22-application-security-and-incident-response) |
| AI and public content abuse | Prompt and output moderation, shared-artifact reports and staff response, staff-controlled suspension and restoration of guest access, appeals, rate limits and spend abuse | Partial · [Shared artifact reports](security.md#shared-artifact-reports) · [Defensive evaluation](tech-stack.md#b3-prompt-injection) |
| Security operations and disclosure | Dependency patching, access reviews, vulnerability reporting, incident handling and customer communications | Partial · [Quality and guardrails](../01-decisions/D-032-quality-gates.md) |

## 8. Support, admin and communications

| Spec topic | Scope | Coverage |
|---|---|---|
| Help center and support journey | Staffed support inbox, help content, customer troubleshooting, triage, escalation and response ownership. Trace guest reports to authorized staff actions and audit entries | Partial · [Launch support](product.md#launch-support-and-metrics) · [Spec 24](spec-plan.md#spec-24-support-moderation-and-billing-corrections) |
| Internal admin and support tools | Runtime configuration, limited job diagnosis, audited credit or billing corrections that preserve ledger history, staff moderation and staff-only restoration of staff-disabled guest access | Partial · [Config reference](config-reference.md) · [Limited support access](security.md) |
| Transactional email and notifications | Brevo integration, a single sender for each receipt or payment notice, then account, renewal, security and job notices. Cover delivery failures and customer preferences | Partial · [Email adapter](../01-decisions/D-031-observability-and-email.md) · [Spec 25](spec-plan.md#spec-25-transactional-email-and-service-communications) |
| Service and release communications | Status page, incident updates, maintenance notices, release notes and changelog | To specify |
| Customer feedback and retention | Feedback capture, support trends, onboarding improvements, cancellation feedback and reactivation options | To specify |

## 9. Platform scaffold and shared foundations

| Spec topic | Scope | Coverage |
|---|---|---|
| Repository and workspace layout | Pinned Node.js, TypeScript and pnpm, one lockfile, Turborepo tasks, buildless shared TypeScript packages, public package entry points and import boundaries | Documented · [Monorepo decision](../01-decisions/D-019-monorepo-and-package-manager.md) |
| Application entry points and boot sequence | Astro/Starlight public site and help, Astro guest viewer at the edge, Vite/React in `apps/web`, and Fastify API. Validate startup config, drain requests before shutdown and keep the converter boundary | Partial · [Process architecture](architecture.md) · [Frontend decisions](../01-decisions/D-020-frontend-frameworks.md) · [Hosting](../01-decisions/D-021-main-process-hosting.md) |
| Shared package inventory | Configuration, API contracts, database, identity, permissions, IDs, errors, logging, HTTP, UI, email and rate limiting, with ownership and dependency rules | Partial · [Repository rules](../../AGENTS.md) · [Workspace layout](../01-decisions/D-019-monorepo-and-package-manager.md) |
| Runtime config and feature registry | Typed environment, settings validation, defaults, staff publication and rollback, audit history and versions pinned to running jobs and retries | Partial · [Runtime configuration](config-reference.md) · [Config-driven decision](../01-decisions/D-009-config-driven-runtime.md) · [Spec 18](spec-plan.md#spec-18-runtime-configuration-and-admin-controls) |
| Shared request and job infrastructure | Account context, auth and entitlement checks, request IDs, logging, errors, HTTP timeouts, rate and concurrency limits and task ownership | Partial · [API boundary](../01-decisions/D-022-api-contract.md) · [Jobs and rate limits](../01-decisions/D-026-jobs-and-progress.md) |
| Integration adapter bootstrap | Provider owner, access deadline and startup checks for enabled integrations. Cover Clerk, Dodo, Neon, R2, Upstash, Brevo, AI and media, search, Xberg and DocConv. Use approved fakes or documented contracts until live checks are available | Partial · [Architecture components](architecture.md#main-application-components) · [Stack by layer](tech-stack.md#a2-stack-by-layer) |
| Application scaffold and shared foundations | Initial workspace and web shells, shared services, local startup, tenant data, CI and staging smoke test | Partial · [V1 specification 1](first-working-scaffold.md) · [Spec 1](spec-plan.md#spec-1-application-scaffold-and-shared-foundations) |
| Scaffold verification and extension guidance | Clean checkout, three running entry points, typed browser-to-API request, tenant isolation, required CI checks and staging smoke and rollback on the same revision | Partial · [Workspace boundaries](../01-decisions/D-019-monorepo-and-package-manager.md) · [Verification order](tech-stack.md#b13-verification-and-build-order) · [Foundation gate](spec-plan.md#phase-5-environments-ci-and-staging-skeleton) |

## 10. Developer experience and engineering workflow

| Spec topic | Scope | Coverage |
|---|---|---|
| Developer onboarding | Tool versions, clean-checkout setup, frozen install, environment selection, local database setup and first successful run | Partial · [Runtime decision](../01-decisions/D-018-runtime-languages.md) · [Repository commands](../../AGENTS.md#commands) · [Spec 16](spec-plan.md#spec-16-developer-setup-and-engineering-workflow) |
| Local development and test environments | Service startup order, app URLs, hot reload, PGlite and Postgres, migrations, development data, provider contract verification and reproducible reset | Partial · [Persistence and local tests](../01-decisions/D-023-persistence-and-storage.md) · [Test environments and provider boundaries](testing.md#test-environments-and-provider-boundaries) |
| Environment variables and secrets workflow | Example config, required settings per service, development credentials, provision and rotation, typed validation and secret scanning | Partial · [Secrets and quality gates](../01-decisions/D-032-quality-gates.md) · [Configuration](config-reference.md) |
| Commands, workspace tasks and build caching | Build, dev, check, smoke, test, lint, format and migration commands, affected-package checks and reproducible CI builds | Partial · [Repository commands](../../AGENTS.md#commands) · [Monorepo decision](../01-decisions/D-019-monorepo-and-package-manager.md) |
| Code quality, boundaries and dependencies | Strict typing, error vocabulary, lint and format, import and dependency checks, licensing and vulnerability review | Documented · [Engineering quality gates](../01-decisions/D-032-quality-gates.md) · [Repository rules](../../AGENTS.md) |
| Test harness and fixtures | Unit, component and real-stack browser tests, deterministic fixtures, visual baselines and verification artifacts. Use approved third-party fakes, PGlite for compatible PR checks, matching Postgres containers nightly and for compatibility-sensitive PRs, and local full Stryker evidence | Partial · [Verification rules](testing.md) · [Quality gates](../01-decisions/D-032-quality-gates.md#consequences) · [Spec 17](spec-plan.md#spec-17-test-harness-and-ci) · [Quality and operational risks](spec-plan.md#quality-and-operational-risks) |
| Debugging and reproducibility | Browser and API diagnostics, previewing component states, job and payment event tracing, local failure reproduction and CI troubleshooting | To specify |
| Contribution, review and release workflow | Change size, review ownership, pull request evidence, git hooks, documentation updates and release handoff | Partial · [Pull request rules](../../AGENTS.md#pull-requests) · [Tooling gates](../01-decisions/D-032-quality-gates.md) |

## 11. Database, storage and data contracts

| Spec topic | Scope | Coverage |
|---|---|---|
| Persistence architecture and data ownership | Postgres and object storage ownership, ephemeral counters and job progress, and authoritative data sources. The plan maps logical records to the feature specs that own them | Partial · [Persistence](../01-decisions/D-023-persistence-and-storage.md) · [Job state](../01-decisions/D-026-jobs-and-progress.md) · [Data model](data-model.md) · [Spec 19](spec-plan.md#spec-19-tenant-data-and-storage-contracts) · [Data ownership](spec-plan.md#data-ownership) |
| Entity relationship diagram and schema catalog | Tables, relationships and cardinality for identity, accounts, billing, chats, artifacts, artifact pages, files, jobs, sharing, settings and audit | To specify |
| Identity, settings and access schema | Internal and provider identities, account ownership, preferences, access grants, entitlement records and audit references | Partial · [Identity](../01-decisions/D-024-auth-adapter.md) · [Tenant ownership](../01-decisions/D-023-persistence-and-storage.md) |
| Deck and revision schema | Artifacts, ordered slide IDs, revision history, assets, styles, source locators, citations, chart data and optimistic version checks | Partial · [Canonical data model](data-model.md) · [Slide representation](../01-decisions/D-017-slide-format.md) |
| Share, comment and activity schema | Share grants, published snapshots, expiry and revocation, comment anchors, activity aggregation and ownership | Partial · [Sharing and comments](sharing-comments.md) · [Share snapshots](../01-decisions/D-035-share-analytics-implementation.md) |
| Billing, credits and provider event schema | Subscription state, entitlement versions, credit grants, reservations, ledger entries, settlement and provider event deduplication | Partial · [Billing ledger](../01-decisions/D-025-billing.md) |
| Jobs, model attempts and outbox schema | Durable job states, locks and recovery, attempt identity, versioned requests, side-effect publication and reconciliation | Partial · [Job persistence](../01-decisions/D-026-jobs-and-progress.md) · [Architecture rules](../../AGENTS.md#architecture-rules) |
| Keys, integrity and tenant policies | Database-generated IDs, foreign keys, unique and check constraints, separate migration and application roles, and application-role isolation tests. Apply ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY and a policy in the migration for each tenant table | Partial · [Database rules](../../AGENTS.md#database-changes) · [Persistence](../01-decisions/D-023-persistence-and-storage.md) |
| Transactions, concurrency and consistency | Versioned edits, atomic writes, locking, stale-update rejection, duplicate-event handling, billing settlement, retries and state recovery. Use an outbox for database writes that publish events | Partial · [Data model](data-model.md) · [Billing](../01-decisions/D-025-billing.md) · [Jobs and recovery](../01-decisions/D-026-jobs-and-progress.md) |
| Migrations, seed data and backfills | Additive migration workflow, schema compatibility, backfill safety, development data, fixtures and migration verification | Partial · [Database rules](../../AGENTS.md#database-changes) · [Migration tooling](../01-decisions/D-023-persistence-and-storage.md) |
| Query plans, indexing and compute | Access patterns for library search, jobs, shares and ledger, index plan, pooling, connection limits and Neon wake-up behavior | Partial · [Neon compute budget](../01-decisions/D-023-persistence-and-storage.md#neon-free-compute-budget) |
| File and object lifecycle | Tenant-scoped keys and metadata, asset references, signed access, storage quotas, 24-hour processing-copy cleanup and private referenced originals. Decide cleanup after the last reference | Partial · [Object storage](../01-decisions/D-023-persistence-and-storage.md) · [Source retention](import-export.md#source-retention) |

## 12. API contracts, events and integrations

| Spec topic | Scope | Coverage |
|---|---|---|
| API architecture and contract generation | One Fastify/oRPC/Zod contract in `@acme/api-contract`, generated client and internal OpenAPI, and a typed workspace bootstrap that works without Postgres | Documented · [Internal API contract](../01-decisions/D-022-api-contract.md) · [Spec 20](spec-plan.md#spec-20-internal-api-events-and-provider-contracts) |
| HTTP conventions and errors | Versioning, request IDs, identity and tenant context, config version, shared status and validation-error shapes, pagination, search, filtering and compatibility | Partial · [Error handling and recovery](error-handling.md) · [API contract](../01-decisions/D-022-api-contract.md) · [Typed errors](../01-decisions/D-032-quality-gates.md) |
| Authorization and request policies | Session and account context, owner or guest authorization, public routes, rate and size limits, idempotency and caching | Partial · [Security](security.md) · [Rate limits](../01-decisions/D-026-jobs-and-progress.md) |
| Account and billing endpoints | Profile and preferences, entitlements, checkout and portal, subscription changes, top-ups, usage history and closure requests | To specify |
| Deck, library and editor endpoints | Search and list, create, update, duplicate and delete, revisions and version conflicts, edits, templates and brand kits | To specify |
| Uploads, source intake and assets endpoints | File acquisition and completion, URL and text inputs, processing progress, validation, ownership and downloads | Partial · [Import catalog](import-export.md#import) · [Object storage](../01-decisions/D-023-persistence-and-storage.md) |
| AI, chat and job contracts | Chat persistence and artifact lookup, A2UI responses, outline approval, generation, revisions, Ask Deck, status, cancel, retry and user-visible error responses | Partial · [A2UI](../01-decisions/D-020-frontend-frameworks.md) · [Job execution](../01-decisions/D-026-jobs-and-progress.md) |
| Streaming and event schemas | Generation activity and previews through the Vercel AI SDK, event identifiers, ordering, terminal state and reconnect. Guest comments use SSE with polling fallback | Partial · [Live progress](../01-decisions/D-026-jobs-and-progress.md) · [Comments transport](../01-decisions/D-012-comments-transport.md) |
| Share, guest and export endpoints | Create and revoke links, publish versions, guest authorization, comments, analytics, export preparation and results | Partial · [Sharing](sharing-comments.md) · [Export catalog](import-export.md#export) |
| Provider webhooks and adapters | Clerk and Dodo events, signatures over original request bytes, replay protection, idempotency, retries and outage reconciliation. Verify approved test fakes and record live contract evidence | Partial · [Webhook boundary](../01-decisions/D-022-api-contract.md) · [Billing reliability](../01-decisions/D-025-billing.md) |
| Admin and operational endpoints | Configuration validation and publication, support actions, finance corrections, moderation, liveness and readiness | Partial · [Config reference](config-reference.md) · [Hosting probes](../01-decisions/D-021-main-process-hosting.md) |
| Contract verification and API exposure | Contract and compatibility tests, permission and failure cases, internal client documentation and deferred public API and MCP | Partial · [Testing](testing.md) · [API scope](product.md#exclusions) |

## 13. AI, rendering and export engineering

| Spec topic | Scope | Coverage |
|---|---|---|
| AI workflow graphs and structured responses | Planning, A2UI, multi-source research, slide authoring, scoped revisions and review outputs, with validation and workflow transitions | Partial · [AI adapters](../01-decisions/D-033-ai-and-media-adapters.md) · [Supplied slide design](references/SLIDES.md) |
| Prompts, skills and model operations | Versioned instructions, prompt roles, template and brand context, model selection, caching, evaluation and rollout | Partial · [AI configuration](config-reference.md) · [Draft authoring guides](references/SLIDES.md#1-the-skills-the-ai-reads) |
| Ingestion and retrieval pipeline | Parse jobs, normalized text and assets, locators, chart data, evidence retrieval, conflict handling and source limits | Partial · [Import and extraction](import-export.md#import) |
| Rendering and content isolation | Spec 12a precedes generation. Define restricted HTML and CSS, the configurable 1920 × 1080 stage, theme ownership, font and asset rules, structured chart data, accessible elements and browser isolation | Partial · [Slide format](../01-decisions/D-017-slide-format.md) · [Supplied HTML design](references/SLIDES.md#4-from-plan-to-slide-html) · [Spec 12](spec-plan.md#spec-12-slide-rendering-and-fidelity) |
| Export pipeline contracts | Saved revision input, browser or converter execution, format mapping, validation, fallbacks and user-visible fidelity results | Partial · [Export decisions](../01-decisions/D-008-export-matrix.md) · [Browser PowerPoint](../01-decisions/D-028-pptx-exporter.md) · [PDF runner](../01-decisions/D-029-pdf-export.md) |
| AI and layout quality evaluation | Grounded claims, verified chart values and defensive input checks. Spec 12b follows the editor, with regression fixtures for clipping, missing assets and overlap, evidence-based thresholds, and visible unresolved problems | Partial · [Layout verification](testing.md#slides-creation-and-editing-checks) · [AI safety evaluation](tech-stack.md#b3-prompt-injection) · [Phase 12 gate](spec-plan.md#phase-12-editor-presenter-and-fidelity) |

## 14. Infrastructure, deployment and production operations

| Spec topic | Scope | Coverage |
|---|---|---|
| Application architecture and hosting | Deployable units, process boundaries, frontend hosting, stack and service dependencies | Documented · [Architecture](architecture.md) · [Technology stack](tech-stack.md#a-adopted) · [Hosting](../01-decisions/D-021-main-process-hosting.md) |
| Environments and deployments | Separate local, CI, staging and production settings and secrets. Deploy Astro and Vite to Cloudflare and Fastify to Render, migrate isolated Neon staging and verify release controls, flags and rollback | Partial · [Quality gates](../01-decisions/D-032-quality-gates.md) · [Staging rehearsal](testing.md#public-launch-rehearsal) · [Spec 21](spec-plan.md#spec-21-environments-deployment-and-routing) |
| Network, domains and edge policies | DNS, TLS, domain routing, origin trust, static and dynamic routes, cache keys, private response boundaries and invalidation | Partial · [Frontend hosting](../01-decisions/D-020-frontend-frameworks.md) · [Published snapshot delivery](../01-decisions/D-035-share-analytics-implementation.md) |
| Capacity, performance and spend | Browser and server performance budgets, queue pressure, provider quotas, Neon compute and AI cost controls. Set operating thresholds from measured staging performance and spend | Partial · [Neon budget](../01-decisions/D-023-persistence-and-storage.md#neon-free-compute-budget) · [Job limits](../01-decisions/D-026-jobs-and-progress.md) · [Spec 28](spec-plan.md#spec-28-capacity-monitoring-and-recovery) |
| Monitoring and on-call | Process-only periodic liveness, separate on-demand database readiness, logs, errors, traces, alerts, service targets, incident owners and outage response. Keep routine probes and CI off hosted Neon | Partial · [Observability](../01-decisions/D-031-observability-and-email.md) · [Hosting probes](../01-decisions/D-021-main-process-hosting.md) |
| Backup, restore and continuity | Database and file backups, provider outage runbooks and recovery targets. Rehearse app rollback and verify that restored data is usable | Partial · [Staging restore rehearsal](testing.md#public-launch-rehearsal) |

## 15. Acceptance, launch and growth

| Spec topic | Scope | Coverage |
|---|---|---|
| Acceptance and regression coverage | Requirements-linked acceptance, customer-facing flows, provider boundaries, billing integrity, account isolation, device coverage and export fidelity | Partial · [Verification rules](testing.md) · [Access and billing checks](testing.md#access-and-billing-checks) |
| Launch readiness | Phase 13 proves the integrated paid Slides flow in staging. Phase 15 repeats it on the release candidate, checks supported browsers, recovery and the release decision before public signup | Partial · [Launch rehearsal](testing.md#public-launch-rehearsal) · [Launch decisions](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [Spec 29](spec-plan.md#spec-29-launch-acceptance-and-readiness) · [Launch exit criteria](spec-plan.md#launch-exit-criteria) |
| Product and business analytics | Checkout completion, time to first export or share, generation failure rate and cost per completed deck including failed attempts. Define event inputs, attribution and consent. Keep guest views opt-in and aggregate, and track revenue and retention under the reporting plan | Partial · [Launch metrics](product.md#launch-support-and-metrics) · [Spec 30](spec-plan.md#spec-30-launch-analytics) · [Analytics and instrumentation](spec-plan.md#analytics-and-instrumentation) |
| Post-launch review and growth | Feedback cadence, pricing experiments, adoption and churn review, channel experiments, capacity and later expansion | To specify |
| Deferred capabilities and open decisions | Existing V1 boundaries, unresolved product choices and future artifacts and integrations | Documented · [V1 boundaries](../feature.md#outside-v1) · [Open V1 choices](../feature.md#v1-details-still-open) · [Spec index grilling](../00-grilling-decision-log.md#27-spec-index-grilling) · [V1 coverage](spec-plan.md#v1-coverage) |

## Open decisions and evidence

| Needed by | Decision or evidence |
|---|---|
| Phases 0 and 7 | Agree the draft test catalog and obtain approved test payment access. Set test pricing and allowance values for billing and verify a provider-approved payment. [Scope and provider access](spec-plan.md#phase-0-decide-scope-and-prepare-provider-access) · [Billing gate](spec-plan.md#phase-7-billing-credit-wallet-and-transactional-email) |
| Phases 5 and 15 | Confirm staging access, DNS, hosting profile and probe details for the scaffold. Confirm the production profile, budgets, incident owners and sign-off for launch. [Staging gate](spec-plan.md#phase-5-environments-ci-and-staging-skeleton) · [Launch gate](spec-plan.md#phase-15-capacity-monitoring-acceptance-and-launch) |
| Phase 10 | Verify remaining source handlers and limits, choose web search, and decide whether to include original-versus-reconstructed screenshot comparison. [Source intake](spec-plan.md#phase-10-sources-themes-and-brand-kits) · [Q24](../00-grilling-decision-log.md#index-round-4-decisions) |
| Phase 11 | Choose the generated-image provider and usage reporting. Settle failed jobs with unknown provider cost and cancelled jobs with missing usage before enabling those paths. [AI workflow](spec-plan.md#phase-11-slide-format-and-ai-workflow) · [Billing decision](../01-decisions/D-025-billing.md#consequences) |
| Phases 12 and 13 | Verify initial languages, editable PowerPoint import, layout fixtures, authenticated converter output, editable PPTX export and standalone HTML. [Editor gate](spec-plan.md#phase-12-editor-presenter-and-fidelity) · [Exports gate](spec-plan.md#phase-13-exports-publishing-and-guest-comments) |
| Phase 14 | Approve the launch catalog, including markets, currencies, prices, allowances and pack lifetime. Confirm source and backup retention, data request handling, policies and analytics consent. [Privacy and operations gate](spec-plan.md#phase-14-privacy-support-policies-and-analytics) |

The plan tracks the owners, deadlines, and deferred scope. [Open decisions and deferred scope](spec-plan.md#open-decisions-and-deferred-scope)

## Supplied design references

| Reference | What it covers |
|---|---|
| [FINAL.md](references/FINAL.md) | Original Notebench build plan covering Slides, a future document workflow, shared SaaS architecture and acceptance fixtures. |
| [SLIDES.md](references/SLIDES.md) | Original slide design covering model authoring guides, themes and CSS, slide HTML and data, preview checks, revisions and browser export. |

For V1 implementation, use the approved [Slides-only scope](product.md#scope), [1920 × 1080 stage](../01-decisions/D-030-slide-stage-size.md), [streamed generation workflow](../01-decisions/D-026-jobs-and-progress.md) and [launch output list](import-export.md#export). The supplied originals retain 11 links to the prototype script, HTML and PPTX fixtures, and `DOCS.md` from the source project. Those assets are absent from this checkout. [Reconciliation decisions](../00-grilling-decision-log.md#23-reconcile-the-notebench-build-plan-with-launch-decisions) · [Evidence registry](../04-evidence/registry.md)

[Architecture decision records](../02-adr/README.md) · [Evidence registry](../04-evidence/registry.md)
