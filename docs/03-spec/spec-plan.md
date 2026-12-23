# Slides V1 specification plan

**16 build phases and 30 specifications.** Start with [Phase 0](#phase-0-decide-scope-and-prepare-provider-access), then build the runnable project in [Phase 1](#phase-1-monorepo-and-quality-baseline). The [specification index](#specification-index) preserves the original spec numbers and links to their detailed scope and acceptance criteria.

Use the feature inventory for launch scope, the graded decisions for approved behavior, and the verification spec for evidence. Phase numbers show build order. Spec numbers identify scope and ownership. [V1 feature inventory](../feature.md) · [Graded decisions](../01-decisions/README.md) · [Verification](testing.md) · [Detailed topic index](README.md)

Start from the owning spec's source links when planning a phase or writing tickets. The grilling log preserves the original answers and later corrections. Use the current graded decisions and topic specs for implementation, and the page map for route and screen ownership. [Grilling decision log](../00-grilling-decision-log.md) · [Page map](page-map.md) · [Architecture decisions](../02-adr/README.md) · [Documentation guide](../00-index.md)

## Build workflow

Run phases 0–15 in order. Record the revision, environment and result for each gate before starting implementation in the next phase. Provider account setup, policy review, design preparation and email copy can progress during earlier phases. Their implementation and verification stay in the scheduled phase.

- **Phase 5** completes the scaffold with a staging smoke run. [Application scaffold](first-working-scaffold.md)
- **Phase 13** proves the first product milestone with one complete paid Slides workflow in staging.
- **Phase 15** completes the launch rehearsal and release decision. [Public launch rehearsal](testing.md#public-launch-rehearsal)

### Phase summary

| Phase | Build sequence | Specs |
|---:|---|---|
| 0 | [Decide scope and prepare provider access](#phase-0-decide-scope-and-prepare-provider-access) | 2, 24, 26, 27 |
| 1 | [Monorepo and quality baseline](#phase-1-monorepo-and-quality-baseline) | 1, 16, 17 |
| 2 | [Shared packages](#phase-2-shared-packages) | 1, 15, 18, 20, 22 |
| 3 | [Database and storage](#phase-3-database-and-storage) | 1, 19, 22, 23 |
| 4 | [API foundation and runtime configuration](#phase-4-api-foundation-and-runtime-configuration) | 1, 18, 20, 22 |
| 5 | [Environments, CI and staging skeleton](#phase-5-environments-ci-and-staging-skeleton) | 1, 17, 21, 22 |
| 6 | [Accounts, access and security baseline](#phase-6-accounts-access-and-security-baseline) | 4, 15, 18, 22 |
| 7 | [Billing, credit wallet and transactional email](#phase-7-billing-credit-wallet-and-transactional-email) | 5, 6, 20, 25, 26 |
| 8 | [Public website and onboarding](#phase-8-public-website-and-onboarding) | 3, 15 |
| 9 | [Chats, artifacts and library](#phase-9-chats-artifacts-and-library) | 7, 19 |
| 10 | [Sources, themes and brand kits](#phase-10-sources-themes-and-brand-kits) | 8, 9, 22, 23 |
| 11 | [Slide format and AI workflow](#phase-11-slide-format-and-ai-workflow) | 6, 9, 10, 12, 18, 25 |
| 12 | [Editor, presenter and fidelity](#phase-12-editor-presenter-and-fidelity) | 8, 9, 11, 12, 15 |
| 13 | [Exports, publishing and guest comments](#phase-13-exports-publishing-and-guest-comments) | 13, 14, 15, 21, 22, 29 |
| 14 | [Privacy, support, policies and analytics](#phase-14-privacy-support-policies-and-analytics) | 23, 24, 26, 27, 30 |
| 15 | [Capacity, monitoring, acceptance and launch](#phase-15-capacity-monitoring-acceptance-and-launch) | 17, 22, 28, 29 |

### Phase 0. Decide scope and prepare provider access

**Goal.** Sign off the paid Slides V1 scope and identify what each phase needs before it starts.

Use the [Phase 0 readiness record](phase-0-readiness.md) to track sign-off, the draft test catalog and provider access.

1. Confirm the launch audience, brief-to-deck workflow, public site scope and release boundaries. Use the glossary definitions of Artifact, Deck and Slide.
2. Draft the three-tier test catalog with monthly and annual billing, monthly grants and candidate markets and currencies. Record which commercial values are provisional.
3. Assign owners and readiness dates for Clerk, Dodo, Neon, Render, Cloudflare, R2, Upstash, Brevo, monitoring and analytics, and the input, converter, search, model and image integrations. Record access status without storing credentials in the plan.
4. Assign finance, policy and support owners. Start policy review and provider applications so they can progress while the scaffold is built.

**Specs.** 2, 24, 26, 27.

**Gate.** The V1 scope and draft test catalog are agreed. Each provider has an owner, status and phase when its access will be needed. Record absent sandboxes and the approved fixture or documented contract used until live verification is possible.

**Result.** Passed on 2026-12-16 in the local planning workspace. The signed-off scope, catalog and provider ownership are in the [Phase 0 readiness record](phase-0-readiness.md). Live provider checks are due in their assigned phases.

### Phase 1. Monorepo and quality baseline

**Goal.** A clean checkout installs, builds, checks and starts the application locally.

See the [Phase 1 specification](phase-1-monorepo-and-quality-baseline.md) for the approved toolchain, verification platforms and quality rules.

1. Create the pnpm/Turborepo workspace, pin the adopted Node.js, TypeScript and pnpm versions, and commit one lockfile. Define public entry points for buildless shared packages.
2. Create the Astro/Starlight public and help entry point in `apps/site`, the Vite/React workspace shell in the agreed `apps/web`, and the Fastify service in `apps/api`. Astro also owns the guest viewer at the Cloudflare edge. Start the local apps with real entry pages and a process-status response.
3. Establish strict TypeScript, Oxfmt and type-aware Oxlint, then wire the repository commands, import and dependency checks, and local hooks. Run the source checks before push and in pull request CI with a frozen install. Run full Stryker and diff branch coverage locally and record the results in the pull request.
4. Document setup, local URLs, build and start commands, debugging, review and verification. Use the scaffold spec for the package and service boundaries.

**Specs.** 1, 16, 17.

**Gate.** A clean checkout installs with the frozen lockfile, builds and starts all three local apps. The pull request that completes Phase 1 passes the full required quality gate, including the real-stack smoke test. Keep each pull request under 400 changed lines of non-generated code.

**Result.** Complete. The local build and three-app browser smoke passed, along with the shared quality checks, coverage and mutation evidence, and all 31 UI, accessibility and Lighthouse checks. Hosted GitHub promotion checks await a configured remote. [Phase 1 verification](testing.md#phase-1-tooling)

### Phase 2. Shared packages

**Goal.** Establish shared configuration, request and UI boundaries before feature code uses them.

1. Use `@acme/config` for shared Zod validation and the explicit browser-safe settings projection. Each app supplies its own environment inputs. Set up typed errors and structured logging with redaction. Keep secrets on the server.
2. Add the shared ID types, the common artifact contract, permission and HTTP boundaries, and deterministic fixtures and approved third-party fakes. Use the existing package contracts, including `@acme/logger`, `@acme/http`, `@acme/authz` and `@acme/ids`. Define the artifact's stable identity and fixed type key independently of its type-specific content. [Artifact model](data-model.md)
3. Add `@acme/api-contract` with a typed workspace bootstrap, generated client types and internal OpenAPI. Connect the workspace to Fastify through that contract. Read bootstrap settings from validated deployment configuration so both workspace bootstrap and process liveness leave Neon idle.
4. Give the public and workspace shells one shared Authorship stylesheet with Light and Dark modes. Include the full shadcn/ui Base UI catalog and recipes, with Storybook coverage and real shell integration. [Design spec](../design.md) · [Shared UI scope](../../.scratch/phase-2-shared-packages/spec.md#ui-reuse)

**Specs.** 1, 15, 18, 20, 22.

**Packages.** Add `@acme/config`, `@acme/errors`, `@acme/http`, `@acme/api-contract`, `@acme/ids`, `@acme/authz`, `@acme/artifacts` and `@acme/ui`. Reuse `@acme/logger`. Implement the contracts and behavior needed by their first consumers or meaningful contract tests. The owning feature specs extend those packages as their workflows arrive. [Phase 2 package inventory](../../.scratch/phase-2-shared-packages/spec.md#phase-2-package-inventory)

**Gate.** The workspace receives validated public settings from Fastify through the typed contract. Workspace bootstrap and `/healthz` work with the database absent. Malformed input returns the shared error shape, and missing required environment settings block startup without revealing secret values. Demonstrate safe English error messages, request correlation, and bounded retries. [Error handling and recovery](error-handling.md)

**Result.** Complete. The built browser suite passed with Postgres stopped, and the shared UI passed its Storybook browser tests. See the local workspace and component catalog in the [preview guide](phase-1-monorepo-and-quality-baseline.md#local-startup-and-smoke-test). Customer sign-in starts in [Phase 6](#phase-6-accounts-access-and-security-baseline). [Phase 2 verification](testing.md#phase-2-shared-packages)

### Phase 3. Database and storage

**Goal.** Establish tenant isolation, migrations and the storage lifecycle.

See the [approved Phase 3 specification](../../.scratch/phase-3-database-and-storage/spec.md) for package boundaries, acceptance evidence and the feature handoffs.

1. Start Postgres 18 in Docker with validated local settings and document the setup and test-data reset. Create separate migration and limited application roles.
2. Build `@acme/db` and the additive migration workflow. Use database-generated IDs, ownership constraints and version checks where needed. Set both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` and add a policy in the same migration for every tenant table.
3. Test authorized reads and writes and cross-tenant denial under the application role. Establish idempotency and the outbox design for writes that publish events, adding tables with their first real use.
4. Define tenant-scoped object paths and signed access. Keep referenced originals private and define 24-hour expiry for temporary processing copies. Map future records to the data ownership table below.

**Specs.** 1, 19, 22, 23.

**Gate.** An empty local database migrates cleanly. The first real insert returns a database-generated UUIDv7. Application-role tests prove both reads and writes stay within the tenant. Concurrent updates to versioned records reject stale writes.

**Result.** Complete. All four live Postgres 18 acceptance tests and migration lint passed. Phase 5 owns the hosted database and object-storage smoke tests. [Phase 3 verification](testing.md#phase-3-database-and-storage)

### Phase 4. API foundation and runtime configuration

**Goal.** Establish reusable request, event and settings behavior before integrating customer workflows.

See the [Phase 4 specification](../../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md) for the approved public settings scope, local permission and recovery boundaries, and acceptance evidence.

1. Wire request IDs, validation, typed errors, and context for internal identity, tenant, permissions and the active configuration version. Add the local context seams for later Clerk and staff checks.
2. Prove write idempotency and the signed-webhook boundary. Verify signatures against original request bytes and prove that event replay preserves the result.
3. Define provider adapter contracts as each phase needs them. Prove event reconnect and the applicable polling fallback through deterministic test cases. Protected production routes use actual authorization when the identity integration lands.
4. Implement versioned configuration, validation, audit, publishing and rollback behind the shared permission boundary. Prove version pinning in tests. Connect staff identity in Phase 6 and real job retries in Phase 11.

**Specs.** 1, 18, 20, 22.

**Gate.** Malformed input fails validation, duplicate events cause no duplicate effects, and reconnect restores the expected test state. Invalid config cannot publish, and a retained configuration version remains available after rollback.

**Result.** Complete on `stage` (live Docker Postgres 18 `pnpm db:verify:pg` 4/4, Schemathesis `4.36.5` 10/10 operations / 3,738 generated cases passed, `oasdiff v1.46.0` breaking check 0 changes against aligned baseline, Playwright E2E 19/19, full `pnpm check`/`knip`/`dup`/`deps:check`/`db:squawk`/`security:check`). PR promotion to `main` waits on configuring a git remote. [Phase 4 verification](testing.md#phase-4-api-foundation-and-runtime-configuration)

### Phase 5. Environments, CI and staging skeleton

**Goal.** Run the same application foundation locally, in CI and in isolated staging.

1. Separate local, CI, staging and production configuration. Obtain approved Cloudflare, Render and isolated Neon staging access before deploying. Prepare the private provider-account inventory, a recovery email outside the Slides domain and MFA backup methods. Rehearse operator recovery before staging reliance.
2. Deploy the Astro and Vite web surfaces to Cloudflare and Fastify to Render. Apply migrations to isolated Neon staging. Verify HTTPS, route ownership and baseline cache separation between guest and workspace surfaces.
3. Keep the routine Render liveness probe process-only. Run database diagnostics on demand. Rehearse deployment and rollback of the scaffold.
4. Add build and real-stack smoke checks for staging. Run compatible checks with PGlite and use the matching Postgres container nightly and on compatibility-sensitive pull requests. Keep routine checks off hosted Neon. Carry local full Stryker evidence into the release verification.

**Specs.** 1, 17, 21, 22.

**Gate.** On one revision, clean checkout, local startup, the typed API request, tenant isolation, required CI checks, deployment smoke and rollback all pass. Periodic liveness leaves Neon idle. This completes the application scaffold.

### Phase 6. Accounts, access and security baseline

**Goal.** Customers can sign in and every protected request enforces its access policy.

1. Wire Clerk through `@acme/auth` for email and Google sign-in, verification and recovery. Resolve provider identity to the internal user and tenant on the server.
2. Implement session expiry, profile and saved preferences. Enforce owner and guest access rules and stronger staff authentication on the server. Connect verified staff identity to config publication and rollback.
3. Apply rate limiting, secret handling, and the defensive upload, URL and moderation boundaries. Complete the access review notes needed for later feature routes.

**Specs.** 4, 15, 18, 22.

**Gate.** A customer can sign in both ways, recover access and reload saved preferences. Expired sessions cannot read private records. Unprivileged staff requests cannot publish configuration or perform staff actions.

### Phase 7. Billing, credit wallet and transactional email

**Goal.** A verified payment grants access and credits exactly once.

1. Publish the three-tier test catalog through runtime configuration. For each tier, annual billing costs less than twelve monthly payments and still grants credits monthly. Verify USD default checkout and a configured country-specific currency against Dodo test mode. [Draft test catalog](phase-0-readiness.md#draft-test-catalog)
2. Integrate Dodo test checkout and verified webhooks. Handle duplicate and out-of-order events, cancellation, expiry and full payment reversals. Preserve the agreed subscription terms for each paid term when publishing catalog updates. [Billing decision](../01-decisions/D-025-billing.md#consequences)
3. Build the wallet, pack expiry, append-only ledger and approval and reservation flow. Charge confirmed billable usage when available. Use the approved estimate for completed work with missing usage and failed generation with known provider cost but missing usage. Release the full hold after failed work with no cost. Late reports leave finalized customer charges unchanged.
4. Define which sender owns receipts and payment notices, then add the Brevo boundary in `@acme/email` and implement the approved transactional notices. Record payout and reporting handoff.
5. Record the two undecided settlement branches for resolution before Phase 11. Confirm final commercial values and pack lifetime before the launch configuration is published.

**Specs.** 5, 6, 20, 25, 26.

**Gate.** A provider-approved test payment grants the exact entitlement and credits. Replay changes no finalized state. Concurrent settlement tests prove the agreed balances and ledger entries, and test notifications have a single owner.

### Phase 8. Public website and onboarding

**Goal.** Guide a new customer from public pricing to the first creation screen.

1. Build the Astro home, pricing and help pages, and connect signup, sign-in and checkout. Use the catalog from Phase 7 and link approved policies as they become available. Keep public signup closed until the launch review.
2. Implement checkout return for confirmed, pending and failed payment. Show the relevant recovery action for pending or failed purchases.
3. Open creation with first-run guidance after confirmed payment. Add responsive layout, keyboard and screen-reader behavior, focus and reduced-motion handling to the shared design system. Phase 9 connects the creation screen to durable chats.

**Specs.** 3, 15.

**Gate.** A first-time staging customer can reach checkout and then the guided creation screen after confirmed payment. Pending and failed payments remain on checkout return.

### Phase 9. Chats, artifacts and library

**Goal.** A customer can persist and reopen the containers that generation will use.

1. Persist a chat on its first submitted message and allow it to reopen before generation. Open artifacts in their originating chat through the agreed workspace route.
2. Add ordered slide IDs and saved revisions, then library listing, search, pagination, archival and deletion rules.
3. Duplicate a saved deck with a new chat, artifact and page IDs and independent private history. Prove removed-slide fallback for owners and carry the rule to the guest viewer in Phase 13.

**Specs.** 7, 19.

**Gate.** Chats reopen with or without artifacts. Library routes survive chat archival, deletion respects the lifecycle, and a duplicate is private and independent.

### Phase 10. Sources, themes and brand kits

**Goal.** Produce reliable evidence and reusable design inputs for generation.

1. Build brief, pasted text, upload, public URL and research intake. Apply configured limits and validate inputs and outbound access. Require approval before an external search sends necessary private source details. Verify data handling by enabled processors before they receive real customer material. [Source privacy](security.md#customer-content-and-external-research)
2. Use Xberg for PDF ingestion and DocConv OCR for slide screenshots. Verify the agreed CSV, caption and PowerPoint extraction paths. Keep extraction and theme discovery separate from editable layout import.
3. Preserve evidence locators and verified table and chart data. Show defined states for unsupported, oversized or unreadable inputs and flag inconsistent source evidence.
4. Build Creative and Template inputs, the starter catalog, saved themes and brand kit rules. Detect conflicting template and brand locks here. Phase 11 presents and resolves the detected conflict with A2UI.
5. Verify the 24-hour processing-copy cleanup and the privacy of referenced originals. Complete editable PPTX layout import after the slide contract exists in Phases 11–12.

**Specs.** 8, 9, 22, 23.

**Gate.** Representative inputs yield traceable evidence and supported assets. Invalid inputs fail safely, temporary copies follow retention rules, and brand and template conflicts produce an explicit decision state.

### Phase 11. Slide format and AI workflow

**Goal.** Generate valid slides with real progress and durable job recovery.

1. Build spec 12a first. Define and validate restricted HTML and CSS, the configurable 1920 × 1080 stage, asset and font rules and structured chart data.
2. Build durable job and provider attempt state in Postgres and orchestrate work in-process with Mastra. Choose the applicable model and image adapters and capture confirmed usage and provider outcomes.
3. Use A2UI for clarification, an editable outline and template or brand conflict resolution. Keep clarification, source research and outline drafting within plan limits. Require approval of the estimate before slide writing and preserve planned slide IDs.
4. Use the Vercel AI SDK stream for actual stages and slide previews. Implement cancel, reconnect and restart recovery. Reuse the recorded configuration version and reconcile ambiguous attempts before retrying.
5. Resolve the two open settlement branches before enabling their job paths. Apply the approved rules from Phase 7 and add applicable job notices through the transactional email boundary.
6. Before reserving credits, enforce AI availability during provider outages or after reaching a spend limit. Verify that in-flight jobs settle and that healthy deck features stay available under their access rules. [Job execution](../01-decisions/D-026-jobs-and-progress.md#consequences)

**Specs.** 6, 9, 10, 12, 18, 25.

**Gate.** On staging, a paid owner resolves an applicable conflict, approves an outline and estimate, receives valid slide previews, and can reconnect or cancel. A controlled restart recovers eligible jobs while completed slides, recorded settings and credit settlement remain consistent.

### Phase 12. Editor, presenter and fidelity

**Goal.** Customers can edit, save, restore and present valid slides across supported devices.

1. Build canvas selection, direct manipulation, text, media, shapes, tables, editable charts, notes and contextual controls. Evaluate UI SDK's canvas behaviors in the real Slides editor. Check zoomed coordinates, selection, transforms and one undo per committed gesture before choosing the canvas integration. Complete supported editable PPTX layout import against the Phase 11 contract. [Editor UI decision](../01-decisions/D-027-editor-and-ui-libraries.md)
2. Implement slide ordering, versioned autosave, stale-write handling, undo and version restore. Add Ask Deck, AI insertion and scoped edits, with one undo per AI revision.
3. Add presenter keyboard controls and verify editing, reload, undo and presentation on phone, tablet and desktop.
4. Build spec 12b. Catch clipping, missing assets and overlap, repair layout where possible, ask before dropping facts and surface remaining issues. Verify fixtures across the initial deck languages and supported browsers.

**Specs.** 8, 9, 11, 12, 15.

**Gate.** Supported devices can edit, reload, undo, handle stale writes and present. Regression fixtures catch layout failures and preserve verified values across editing and export inputs.

### Phase 13. Exports, publishing and guest comments

**Goal.** Prove the first complete paid Slides workflow in staging.

1. Export the selected saved revision as editable PPTX, whole-deck PDF, per-slide PNG and offline HTML. Preserve supported editable objects and disclose whole-slide image fallbacks.
2. Publish the whole saved revision with one active share grant. Support manual updates by default and opt-in Live updates for saved edits. Test guest refresh, view and comment access, password, expiry, revocation and same-link reactivation.
3. Open the published revision through the Astro guest route. Show written citations, preserve supported comment anchors, and support display names, guest downloads, and SSE with polling fallback for comments.
4. Verify guest cache and revocation behavior and that notes, chats, originals and structured citations stay private. Exercise removed-slide fallback.
5. Run one staging journey from signup and a provider-approved test payment through A2UI, live generation, editing, all exports and a guest viewing and commenting on the published deck.

**Specs.** 13, 14, 15, 21, 22, 29.

**Gate.** One staging revision passes the full paid journey, each export opens in its target and offline HTML opens without network access. Sharing permissions, expiry and revocation take effect. This is the first product milestone.

### Phase 14. Privacy, support, policies and analytics

**Goal.** Finish the launch operations a real customer will depend on.

1. Verify supported account data export and deletion, publication and backup retention and cleanup after the final source reference.
2. Verify the staffed inbox, guest reports, audited billing corrections and staff suspension and restoration. Confirm that owners cannot restore staff-disabled guest access.
3. Publish approved terms, privacy, acceptable use, content rights, refunds and cancellation disclosures. Match signup and checkout to the final commercial catalog and policy decisions.
4. Verify hosted analytics inputs for checkout completion, time to first export or share, generation failures and cost per completed deck including failed attempts. Confirm consent and limit guest analytics to opt-in aggregates.

**Specs.** 23, 24, 26, 27, 30.

**Gate.** A test data request and guest report are traceable end to end. Support and finance have approved operating flows, public policies match them, and the agreed analytics inputs are recorded once.

### Phase 15. Capacity, monitoring, acceptance and launch

**Goal.** Verify the launch candidate and recovery procedures before opening signup.

1. Set budgets for capacity and provider spend from staging measurements. Verify monitoring and escalation with named on-call and incident owners.
2. Run restart and outage drills. Complete the security review and defensive moderation regressions.
3. Repeat the full paid flow on the launch candidate. Verify editing, publishing and downloads on iPhone Safari, Android Chrome and current desktop Chrome, Edge, Firefox and Safari. Review evidence from five guided first-deck sessions. [Launch rehearsal](testing.md#public-launch-rehearsal)
4. Rehearse app rollback and database restore. Reconcile payments, credit holds, revoked links and deletions before resuming affected flows. Confirm required CI and Stryker evidence, and record release blockers for review. [Recovery rehearsal](testing.md#recovery-rehearsal)

**Specs.** 17, 22, 28, 29.

**Gate.** The launch exit criteria pass for the release candidate, rollback and restore evidence is recorded, and the release review approves opening public signup.

## Specification index

| No. | Specification | Phases | Coverage |
|---:|---|---|---|
| 1 | [Application scaffold and shared foundations](#spec-1-application-scaffold-and-shared-foundations) | 1, 2, 3, 4, 5 | Workspace and local startup, web and API entry points, shared UI and service packages, configuration, tenant data and storage, CI, and staging deployment. |
| 2 | [V1 scope and positioning](#spec-2-v1-scope-and-positioning) | 0 | Lectern's product direction, launch audience, paid access, public site scope and release boundaries. |
| 3 | [Public website and first-run onboarding](#spec-3-public-website-and-first-run-onboarding) | 8 | Public pages, pricing and sign-up entry points, navigation, and the route from confirmed checkout to the first deck. |
| 4 | [Accounts, settings, and access](#spec-4-accounts-settings-and-access) | 6 | Email and Google sign-in, recovery, sessions, profile, preferences, and access for owners, guests, and staff. |
| 5 | [Plans, subscriptions, and checkout](#spec-5-plans-subscriptions-and-checkout) | 7 | Three paid tiers, annual pricing, monthly credit grants, checkout, receipts, renewals, cancellation, and paid access expiry. |
| 6 | [Credit wallet and settlement](#spec-6-credit-wallet-and-settlement) | 7, 11 | Estimates and approval, credit holds, purchased packs and expiry, ledger entries, and charges for completed, failed, or cancelled AI work. |
| 7 | [Chat, artifacts, and deck library](#spec-7-chat-artifacts-and-deck-library) | 9 | Chat persistence and archival, library search and reopening, duplication with fresh IDs, deletion, and `/:chatId/:artifactId/:contentId`. |
| 8 | [Source intake, research, and citations](#spec-8-source-intake-research-and-citations) | 10, 12 | Uploads, URLs, web research, input limits, Xberg PDF ingestion, DocConv screenshot OCR, PowerPoint extraction, and citations. |
| 9 | [Themes, templates, and brand kits](#spec-9-themes-templates-and-brand-kits) | 10, 11, 12 | Creative and Template flows, starter designs, reusable brand rules, PowerPoint theme import, and A2UI conflict resolution. |
| 10 | [AI workflow and job recovery](#spec-10-ai-workflow-and-job-recovery) | 11 | A2UI clarification, outline approval, model and image providers, live progress, cancellation, retries, and recovery after reconnect or restart. |
| 11 | [Slides editor, AI revisions, and presenter](#spec-11-slides-editor-ai-revisions-and-presenter) | 12 | Canvas controls, text, media, tables and charts, Ask Deck, AI slide insertion, autosave, undo, version restore, and presentation. |
| 12 | [Slide rendering and fidelity](#spec-12-slide-rendering-and-fidelity) | 11, 12 | Restricted HTML and CSS, fonts, assets, chart accuracy, clipping and overlap checks, layout repair, and fidelity fixtures. |
| 13 | [Exports and downloads](#spec-13-exports-and-downloads) | 13 | Editable PowerPoint, deck PDF, per-slide PNG and offline HTML, including revision selection, access rules, and fallback disclosures. |
| 14 | [Publishing, sharing, and guest comments](#spec-14-publishing-sharing-and-guest-comments) | 13 | `/:artifactId/:contentId`, whole-deck publication, one active share grant, comments, expiry, revocation, and guest downloads. |
| 15 | [Design system and accessibility](#spec-15-design-system-and-accessibility) | 2, 6, 8, 12, 13 | Components, design tokens, screen states, responsive layouts, keyboard and screen-reader behavior, localization, and interface copy. |
| 16 | [Developer setup and engineering workflow](#spec-16-developer-setup-and-engineering-workflow) | 1 | Tooling, local startup, fixtures and resets, workspace commands, debugging, hooks, code review, and release handoff. |
| 17 | [Test harness and CI](#spec-17-test-harness-and-ci) | 1, 5, 15 | Unit, integration and browser tests, PGlite and Postgres, approved provider fakes, fixtures, and locally recorded mutation evidence. |
| 18 | [Runtime configuration and admin controls](#spec-18-runtime-configuration-and-admin-controls) | 2, 4, 6, 11 | Settings validation, staff permissions, publication, rollback, audit history, and configuration versions for active jobs and retries. |
| 19 | [Tenant data and storage contracts](#spec-19-tenant-data-and-storage-contracts) | 3, 9 | Entity schemas, row-level security, keys, transactions, indexes, migrations, job and billing records, and object storage. |
| 20 | [Internal API, events, and provider contracts](#spec-20-internal-api-events-and-provider-contracts) | 2, 4, 7 | Typed endpoints, validation and errors, stream and reconnect events, signed webhooks, idempotency, and adapter contracts. |
| 21 | [Environments, deployment, and routing](#spec-21-environments-deployment-and-routing) | 5, 13 | Local, CI, staging, and production environments, Render and Cloudflare deployment, DNS, TLS, routing, caching, and rollback. |
| 22 | [Application security and incident response](#spec-22-application-security-and-incident-response) | 2, 3, 4, 5, 6, 10, 13, 15 | Tenant isolation, secret handling, safe uploads and URLs, AI safeguards, access reviews, and security incident response. |
| 23 | [Data privacy, retention, and account requests](#spec-23-data-privacy-retention-and-account-requests) | 3, 10, 14 | Data export and deletion, source and snapshot retention, 24-hour temporary-file cleanup, telemetry privacy, and backup expiry. |
| 24 | [Support, moderation, and billing corrections](#spec-24-support-moderation-and-billing-corrections) | 0, 14 | Help center, support inbox, issue escalation, guest reports, audited billing corrections, and staff suspension or restoration of guest access. |
| 25 | [Transactional email and service communications](#spec-25-transactional-email-and-service-communications) | 7, 11 | Account and payment email, job and security notices, delivery failures, maintenance notices, and service status updates. |
| 26 | [Launch markets, pricing, and finance](#spec-26-launch-markets-pricing-and-finance) | 0, 7, 14 | Launch regions and currencies, pricing and cost assumptions, merchant responsibilities, payouts, and financial reporting. |
| 27 | [Customer policies and launch review](#spec-27-customer-policies-and-launch-review) | 0, 14 | Terms, privacy, acceptable use, content rights, refund and cancellation disclosures, and legal review. |
| 28 | [Capacity, monitoring, and recovery](#spec-28-capacity-monitoring-and-recovery) | 15 | Performance and spend limits, provider quotas, logs and alerts, on-call ownership, backups, and outage recovery. |
| 29 | [Launch acceptance and readiness](#spec-29-launch-acceptance-and-readiness) | 13, 15 | Staging signup and test payment, the full paid deck workflow, supported browsers, exports, guest access, rollback, and restore. |
| 30 | [Launch analytics](#spec-30-launch-analytics) | 14 | Checkout completion, time to first export or share, generation failure rate, and cost per completed deck. |

## Detailed specifications

Use the phase gates to sequence the work. The dependencies below apply to the relevant part of a spec. For example, the Phase 2 UI foundation supports account screens in Phase 6, and later phases extend and verify the design system.

### Spec 1. Application scaffold and shared foundations

**Depends on.** None.

**Covers.** Create the pnpm/Turborepo workspace, lockfile and task graph. Add buildless shared packages, typed environment and runtime settings, error and logging boundaries, app entry points, the typed API, tenant-aware persistence and storage, quality checks, and the staging smoke test. [Scaffold spec](first-working-scaffold.md) · [Adopted stack](tech-stack.md#a-adopted)

**Related sources.** [Signed-in workspace](page-map.md#signed-in-workspace) · [Scaffold approvals](../00-grilling-decision-log.md#30-phase-1-monorepo-and-quality-baseline) · [Shared package approvals](../00-grilling-decision-log.md#32-phase-2-shared-packages) · [D-015](../01-decisions/D-015-toolchain.md) · [D-018](../01-decisions/D-018-runtime-languages.md) · [D-019](../01-decisions/D-019-monorepo-and-package-manager.md) · [D-020](../01-decisions/D-020-frontend-frameworks.md) · [D-022](../01-decisions/D-022-api-contract.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [D-027](../01-decisions/D-027-editor-and-ui-libraries.md) · [Stack architecture](../02-adr/0009-technology-stack.md)

**Done when.** A clean checkout can build and start the public and guest entry points, the workspace shell and Fastify. A typed browser-to-API request succeeds, the Postgres checks prove isolation, and the same revision passes the Cloudflare and Render smoke test.

**Open or to verify.** Record the selected compatible tool versions and the development resources available for staging. Customer sign-in and saved-chat workflows are owned by specs 4 and 7.

### Spec 2. V1 scope and positioning

**Depends on.** None.

**Covers.** Lectern is a general-purpose AI artifact workspace. Presentations are the first product priority, and Docs follows the PPTX work. The broader direction includes PDF, Sheets and UI design artifacts. Define the brief-to-deck outcome, paid-only owner access, global audience, public site scope and the distinction between Artifact, Deck and Slide. [Product direction](../00-grilling-decision-log.md#31-lectern-product-direction-and-v1-scope) · [Public page map](page-map.md#public-website-and-help) · [V1 feature inventory](../feature.md) · [Glossary](../../GLOSSARY.md)

**Related sources.** [Launch audience and access · Q69–Q71](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [V1 sign-off](../00-grilling-decision-log.md#28-phase-0-scope-and-billing-sign-off) · [D-001](../01-decisions/D-001-product-name.md) · [D-002](../01-decisions/D-002-artifact-types.md) · [D-003](../01-decisions/D-003-pdf-is-export.md) · [D-004](../01-decisions/D-004-no-design-type.md) · [D-025](../01-decisions/D-025-billing.md)

**Done when.** The public site, workspace and launch checklist agree on which artifact types, capabilities and outputs customers can use at launch.

**Open or to verify.** Confirm the Docs release milestone, the role of PDF and UI Design in the artifact roadmap, and how the public site should describe upcoming capabilities. [Product direction](../00-grilling-decision-log.md#31-lectern-product-direction-and-v1-scope)

### Spec 3. Public website and first-run onboarding

**Depends on.** Specs 2, 4, 5 and the shared UI from spec 15. Phase 9 connects the creation route to spec 7's durable chat workflow.

**Covers.** Implement the V1 public site and connect signup, sign-in, checkout return and first creation. Use the policy and service-status requirements from their owning specs. Keep guidance inside creation after confirmed payment. Give pending or failed payments their own recovery state. [Public website](page-map.md#public-website-and-help) · [Checkout routes](page-map.md#access-and-checkout)

**Related sources.** [Checkout and first-run guidance · Q6](../00-grilling-decision-log.md#index-round-1-decisions) · [Approved public pages](../00-grilling-decision-log.md#31-lectern-product-direction-and-v1-scope) · [D-020](../01-decisions/D-020-frontend-frameworks.md) · [D-024](../01-decisions/D-024-auth-adapter.md) · [D-025](../01-decisions/D-025-billing.md) · [D-027](../01-decisions/D-027-editor-and-ui-libraries.md)

**Done when.** A first-time owner can follow the pricing and checkout path. Confirmed payment opens creation with guidance. Pending and failed payments remain on checkout return.

**Open or to verify.** Finalize public page copy, example content and the exact navigation and recovery text with the commercial inputs from spec 26.

### Spec 4. Accounts, settings, and access

**Depends on.** Specs 1, 15, 19, 20.

**Covers.** Specify email and Google sign-in through Clerk, verification and recovery, session expiry, stable internal identity, profile and saved preferences. Cover guest access, account ownership and stronger staff authentication. [Auth decision](../01-decisions/D-024-auth-adapter.md) · [Accounts page map](page-map.md#account-and-billing)

**Related sources.** [Access and checkout](page-map.md#access-and-checkout) · [Internal admin and support](page-map.md#internal-admin-and-support) · [Sign-in and privileged access · Q108](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Owner and guest model · Q71](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [D-025](../01-decisions/D-025-billing.md) · [D-006](../01-decisions/D-006-sharing-and-comments.md)

**Done when.** A customer can create an account, sign in with each supported method, recover access and persist preferences. An expired session cannot read private records, and staff permissions are enforced server-side.

**Open or to verify.** Define the remaining session, recovery and preference details in the account spec. Verify Clerk with approved development credentials.

### Spec 5. Plans, subscriptions, and checkout

**Depends on.** Specs 4, 18, 19, 20, 26.

**Covers.** Define three paid tiers with common features, allowances, monthly and discounted annual billing, monthly credit grants, first checkout, renewals, receipts, self-service cancellation and access expiry. Dodo events grant entitlements and credits once. [Billing decision](../01-decisions/D-025-billing.md)

**Related sources.** [Access and checkout](page-map.md#access-and-checkout) · [Account and billing](page-map.md#account-and-billing) · [Plan tiers and intervals · Q38–Q39](../00-grilling-decision-log.md#index-round-6-decisions) · [Paid terms and payment reversals · Q7–Q8](../00-grilling-decision-log.md#29-customer-and-operator-readiness)

**Done when.** A provider-approved test payment grants the expected access and credits. Duplicate and out-of-order events preserve the correct subscription state. Annual plans issue credits monthly and expired owners have the agreed access.

**Open or to verify.** Exact prices, plan allowances, the launch catalog and provider-approved payment evidence remain open.

### Spec 6. Credit wallet and settlement

**Depends on.** Specs 5, 18, 19, 20.

**Covers.** Specify estimates and owner approval, reservations, action prices, usage settlement, top-up expiry, ledger history and balance display. Apply the approved estimate to completed actions missing usage and failed jobs with known provider cost but missing usage. Release the full hold if no provider cost was incurred. [Settlement rules](../01-decisions/D-025-billing.md#consequences)

**Related sources.** [Account and billing](page-map.md#account-and-billing) · [Panels, dialogs and route states](page-map.md#panels-dialogs-and-route-states) · [Approval, expiry and settlement · Q40–Q43](../00-grilling-decision-log.md#index-round-6-decisions) · [Credit rules · Q110–Q114](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Credit reversals · Q8](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [D-025](../01-decisions/D-025-billing.md)

**Done when.** Tests show exact balances and ledger entries for completed, failed, cancelled and concurrently retried work wherever a settlement rule is agreed. A late usage report leaves a finalized customer charge unchanged.

**Open or to verify.** Decide action prices, pack lifetime, settlement when failed-job cost is unknown, and settlement when a cancelled job has missing usage.

### Spec 7. Chat, artifacts, and deck library

**Depends on.** Specs 4, 19, 20.

**Covers.** Persist a chat on the first submitted message. Define library search, reopen, archive and delete rules. Set an artifact's type at creation and use it to select its editor every time the artifact reopens. Preserve planned page IDs on retries and duplicate saved editable content into a new chat with fresh artifact and page IDs. [Data rules](data-model.md#graded-rules) · [Artifact routes](page-map.md#artifact-routes)

**Related sources.** [Signed-in workspace](page-map.md#signed-in-workspace) · [Chat and planned slide identity · Q1–Q2](../00-grilling-decision-log.md#index-round-1-decisions) · [Archival, duplication and removed slides · Q9–Q11](../00-grilling-decision-log.md#index-round-2-decisions) · [Independent copies and chat creation · Q17–Q18, Q22](../00-grilling-decision-log.md#index-round-3-decisions) · [Fixed artifact type and shared contracts](../00-grilling-decision-log.md#32-phase-2-shared-packages) · [D-002](../01-decisions/D-002-artifact-types.md) · [D-005](../01-decisions/D-005-standalone-app-and-panel.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [D-027](../01-decisions/D-027-editor-and-ui-libraries.md)

**Done when.** A chat reopens before generation. Two artifacts reopen in the correct chat. Duplicating a deck creates private, independent history and identity. Archival preserves library access, and deletion enforces the agreed lifecycle.

**Open or to verify.** Define library pagination, filtering and search behavior. Carry removed-slide routing through the owner and guest paths.

### Spec 8. Source intake, research, and citations

**Depends on.** Specs 7, 19, 20, 22.

**Covers.** Cover briefs, pasted text, uploads, public URLs and researched sources. Use Xberg for PDF and DocConv OCR for slide screenshots. Separate content extraction from editable PPTX import and theme extraction. Preserve evidence locators and verified chart and table values. [Import matrix](import-export.md#import) · [PDF and screenshot intake](import-export.md#pdf-and-screenshot-ingestion)

**Related sources.** [Panels, dialogs and route states](page-map.md#panels-dialogs-and-route-states) · [Sources and import approvals · Q93–Q98, Q109](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [PDF and screenshot routing correction](../00-grilling-decision-log.md#pdf-routing-correction) · [Evidence, limits and deferred intake · Q121–Q128](../00-grilling-decision-log.md#confirmed-decisions) · [External research approval · Q9](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [Open screenshot comparison · Q24](../00-grilling-decision-log.md#index-round-4-decisions) · [D-007](../01-decisions/D-007-imports.md) · [D-016](../01-decisions/D-016-converter-contract.md) · [D-033](../01-decisions/D-033-ai-and-media-adapters.md) · [Import boundary rationale](../02-adr/0006-import-boundary.md)

**Done when.** Representative accepted inputs yield useful text or assets with traceable locators. Unsupported, over-limit or unreadable inputs produce their agreed state. Conflicting or unsupported factual claims are surfaced.

**Open or to verify.** Verify the per-format handlers, including CSV and caption intake. Choose search providers, remaining input limits and the optional screenshot comparison.

### Spec 9. Themes, templates, and brand kits

**Depends on.** Specs 7, 8, 15, 18.

**Covers.** Specify Creative and Template flows, starter designs, saved themes, reusable brand kit assets and editable template fill. Distinguish visual rules from content instructions and resolve template and brand locks through A2UI before generation. [Deck creation](product.md#creating-a-deck) · [PowerPoint import](tech-stack.md#powerpoint-import-design)

**Related sources.** [Signed-in workspace](page-map.md#signed-in-workspace) · [Panels, dialogs and route states](page-map.md#panels-dialogs-and-route-states) · [Starter gallery and visual rules · Q99–Q100](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Creative, Template and brand kits · Q129, Q135–Q136](../00-grilling-decision-log.md#confirmed-decisions) · [Template and brand conflicts · Q7](../00-grilling-decision-log.md#index-round-1-decisions) · [D-009](../01-decisions/D-009-config-driven-runtime.md) · [D-017](../01-decisions/D-017-slide-format.md) · [D-027](../01-decisions/D-027-editor-and-ui-libraries.md)

**Done when.** A brief uses the Creative flow, a supplied template uses the Template flow, reusable brand rules carry through editing and exports, and conflicting locks require a decision before writing slides.

**Open or to verify.** Set the starter catalog and prove editable theme and layout import against representative PowerPoint files.

### Spec 10. AI workflow and job recovery

**Depends on.** Specs 6, 7, 8, 9, 18, 20.

**Covers.** Define A2UI clarification, editable outline and approval, provider selection, real job stages, previews, cancellation, reconnect and restart recovery. Preserve stable planned page IDs and the original configuration version on retry. Reconcile ambiguous model attempts before replay. [Jobs and progress](../01-decisions/D-026-jobs-and-progress.md) · [AI and media adapters](../01-decisions/D-033-ai-and-media-adapters.md)

**Related sources.** [Panels, dialogs and route states](page-map.md#panels-dialogs-and-route-states) · [Clarification and live progress · Q86–Q87](../00-grilling-decision-log.md#24-slides-creation-editing-and-export-fidelity) · [Generate approval and retry · Q90–Q91](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Live activity and internal model selection · Q139–Q140](../00-grilling-decision-log.md#confirmed-decisions) · [Configuration on retries · Q23](../00-grilling-decision-log.md#index-round-3-decisions) · [Provider outage and spending limits · Q10](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [D-022](../01-decisions/D-022-api-contract.md) · [D-025](../01-decisions/D-025-billing.md)

**Done when.** A paid owner approves a deck, sees real stage progress and can disconnect, cancel or resume eligible work while completed slides and credit state remain consistent.

**Open or to verify.** Choose the generated-image provider, finish provider and usage contracts, and verify restart behavior, job limits and reconciliation in staging.

### Spec 11. Slides editor, AI revisions, and presenter

**Depends on.** Specs 7, 9, 10, 15, 19.

**Covers.** Cover text, media, shapes, tables, editable charts and speaker notes. Specify contextual tools, Ask Deck, AI insertion and scoped edits, canvas gestures, slide ordering, autosave, undo, version restore and presenter controls. [Editor behavior](product.md#artifact-controls-and-slide-editing) · [Editor decisions](../01-decisions/D-027-editor-and-ui-libraries.md)

**Related sources.** [Artifact routes](page-map.md#artifact-routes) · [Panels, dialogs and route states](page-map.md#panels-dialogs-and-route-states) · [Editor, saved revisions and device scope · Q102–Q105, Q118](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Contextual tools and revision scope · Q130, Q132, Q137](../00-grilling-decision-log.md#confirmed-decisions) · [AI slide insertion · Q25](../00-grilling-decision-log.md#index-round-4-decisions) · [D-005](../01-decisions/D-005-standalone-app-and-panel.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md)

**Done when.** A customer can edit on phone, tablet and desktop, reload saved edits, undo a gesture or AI revision as a single change, resolve stale writes and present the deck with keyboard controls.

**Open or to verify.** Verify device performance, selection and touch behavior, and the first deck-language fixtures within the editing workflow.

### Spec 12. Slide rendering and fidelity

**Depends on.** Specs 8 and 9 for inputs. Spec 12a is a prerequisite for spec 10. Spec 12b uses the editor from spec 11.

**Covers.** Phase 11 delivers **12a**, the restricted slide contract, validator, configurable 1920 × 1080 stage, font and asset rules, and structured chart data. Phase 12 delivers **12b**, fidelity checks for clipping, missing assets and unintended overlap, plus layout repair and representative fixtures. Reflow or split content and ask before dropping facts. [Slide format](../01-decisions/D-017-slide-format.md) · [Stage size](../01-decisions/D-030-slide-stage-size.md)

**Related sources.** [Languages and render checks · Q92, Q101](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Layout repair · Q138](../00-grilling-decision-log.md#confirmed-decisions) · [Slide stage · Q84](../00-grilling-decision-log.md#23-reconcile-the-notebench-build-plan-with-launch-decisions) · [D-010](../01-decisions/D-010-browser-first.md) · [Browser-first rationale](../02-adr/0003-browser-first-rendering.md)

**Done when.** Generated slides pass the contract before they are saved. Editor fixtures detect layout and evidence regressions, and unresolved issues stay visible on the affected slide.

**Open or to verify.** Establish fidelity fixtures and derive tolerances from evidence across supported languages and browsers.

### Spec 13. Exports and downloads

**Depends on.** Specs 11, 12, 19, 20.

**Covers.** Export the selected saved revision as editable PPTX, whole-deck PDF, per-slide PNG and offline HTML. Define owner and guest permissions, fallback disclosures, presenter notes and native versus raster PPTX output. [Export catalog](import-export.md#export) · [PPTX decision](../01-decisions/D-028-pptx-exporter.md) · [PDF decision](../01-decisions/D-029-pdf-export.md)

**Related sources.** [Guest sharing](page-map.md#guest-sharing) · [Panels, dialogs and route states](page-map.md#panels-dialogs-and-route-states) · [Offline HTML output · Q83](../00-grilling-decision-log.md#23-reconcile-the-notebench-build-plan-with-launch-decisions) · [Editable PPTX and disclosed fallback · Q89](../00-grilling-decision-log.md#24-slides-creation-editing-and-export-fidelity) · [Guest downloads and private data · Q14](../00-grilling-decision-log.md#index-round-2-decisions) · [Visible citations · Q19](../00-grilling-decision-log.md#index-round-3-decisions) · [D-003](../01-decisions/D-003-pdf-is-export.md) · [D-008](../01-decisions/D-008-export-matrix.md) · [D-010](../01-decisions/D-010-browser-first.md) · [D-016](../01-decisions/D-016-converter-contract.md) · [Per-artifact export rationale](../02-adr/0007-export-per-artifact-type.md)

**Done when.** Each supported output opens in its target viewer. Offline HTML works without the network, supported PPTX objects stay editable, and whole-slide image fallbacks are identified.

**Open or to verify.** Verify authenticated PDF conversion, editable PPTX and offline HTML artifacts. The supplied prototype fixtures are absent from this workspace.

### Spec 14. Publishing, sharing, and guest comments

**Depends on.** Specs 7, 12, 13, 19, 20, 22.

**Covers.** Publish the whole saved deck revision with one active share grant, manual updates by default, and opt-in Live updates for saved edits. Cover same-link reactivation, view and comment access, passwords, expiry, guest downloads, display names, comment anchors and live SSE with polling fallback. [Sharing rules](sharing-comments.md) · [Guest routes](page-map.md#guest-sharing)

**Related sources.** [Guest controls · Q106–Q107](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Grant and publication · Q3–Q5](../00-grilling-decision-log.md#index-round-1-decisions) · [Revocation, visibility and comment anchors · Q12–Q16](../00-grilling-decision-log.md#index-round-2-decisions) · [Citations and display names · Q19–Q20](../00-grilling-decision-log.md#index-round-3-decisions) · [Saved revisions and Live updates](../00-grilling-decision-log.md#32-phase-2-shared-packages) · [D-005](../01-decisions/D-005-standalone-app-and-panel.md) · [D-006](../01-decisions/D-006-sharing-and-comments.md) · [D-012](../01-decisions/D-012-comments-transport.md) · [D-035](../01-decisions/D-035-share-analytics-implementation.md) · [Comments transport rationale](../02-adr/0005-comments-over-sse.md)

**Done when.** With Live updates off, saved edits stay private until the owner publishes. With it on, successfully saved edits publish after a short delay. Open guest viewers update without a manual reload. Guests see the published deck and written citations. Revocation, expiry, comment permissions and removed-slide fallback behave as agreed. Private notes, chat and sources stay private.

**Open or to verify.** Verify publication, revocation and caching together with spec 21. Define remaining viewer states and aggregate analytics behavior under spec 30.

### Spec 15. Design system and accessibility

**Depends on.** Spec 1.

**Covers.** Specify shared tokens, components and route states across app, guest and staff surfaces. Cover responsive layouts, keyboard and screen-reader flow, visible focus, reduced motion, error recovery and English UI copy. Deck languages and editor text direction are covered with specs 11–13. [UI decision](../01-decisions/D-027-editor-and-ui-libraries.md) · [Launch browser matrix](testing.md#launch-browsers)

**Related sources.** [Authorship design tokens](../design.md) · [Panels, dialogs and route states](page-map.md#panels-dialogs-and-route-states) · [Device and accessibility decisions · Q105](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Browser coverage · Q37](../00-grilling-decision-log.md#index-round-5-decisions) · [Shared components and Authorship](../00-grilling-decision-log.md#32-phase-2-shared-packages) · [D-020](../01-decisions/D-020-frontend-frameworks.md)

**Done when.** Key actions can be completed with keyboard, pointer and touch. Loading, empty and error states are understandable, and editor and guest surfaces pass the agreed browser checks.

**Open or to verify.** Extend the shared visual tokens and the shell accessibility and responsive fixtures as account, onboarding, editor and guest workflows arrive.

### Spec 16. Developer setup and engineering workflow

**Depends on.** Spec 1.

**Covers.** Define the contributor workflow for frozen installs, environment setup, local Postgres, migration and resets, workspace commands, debugging, hooks, code review and release handoff. [Repository commands](../../AGENTS.md#commands) · [Monorepo decision](../01-decisions/D-019-monorepo-and-package-manager.md)

**Related sources.** [Approved tooling and workflow](../00-grilling-decision-log.md#30-phase-1-monorepo-and-quality-baseline) · [D-015](../01-decisions/D-015-toolchain.md) · [D-018](../01-decisions/D-018-runtime-languages.md) · [D-032](../01-decisions/D-032-quality-gates.md)

**Done when.** A developer follows the setup guide from a clean checkout, runs each app and its checks, then resets local data without using a hosted database.

**Open or to verify.** Verify the published contributor workflow against the hosted repository when it is configured. Windows and Linux have passed the local setup and browser smoke. [Phase 1 tooling and status](phase-1-monorepo-and-quality-baseline.md#implementation-status)

### Spec 17. Test harness and CI

**Depends on.** Specs 1, 16.

**Covers.** Own unit and browser harnesses, deterministic fixtures, PGlite-compatible checks, matching Postgres containers, approved provider fakes, lint, typecheck and quality reports. Run full repo-wide Stryker locally and attach the results to the pull request. [Verification rules](testing.md) · [Quality gates](../01-decisions/D-032-quality-gates.md)

**Related sources.** [Database, providers and test evidence · Q28–Q33](../00-grilling-decision-log.md#index-round-4-decisions) · [Current test placement and thresholds](../00-grilling-decision-log.md#30-phase-1-monorepo-and-quality-baseline) · [D-013](../01-decisions/D-013-evidence-grading.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [Architecture record policy](../02-adr/0001-record-architecture-decisions.md) · [Evidence grading rationale](../02-adr/0008-evidence-and-grading.md)

**Done when.** The pull request passes fast CI checks and provides local real-stack smoke, mutation and coverage evidence. Test changes break on the regression with no app-internal mocks, skipped tests or threshold reductions.

**Open or to verify.** Attach coverage and mutation evidence for the closing pull request's revision and base. Verify the hosted checks after the remote is configured. Preserve the matching Postgres checks for compatibility-sensitive changes and collect provider evidence in the owning phase.

### Spec 18. Runtime configuration and admin controls

**Depends on.** Specs 1, 19.

**Covers.** Define typed validation and access for runtime settings, staff permissions, audit, publish and rollback. Cover branding, plans, limits, themes, prompts, models, handlers, and configuration versions for active jobs and retries. [Configuration reference](config-reference.md#rules)

**Related sources.** [Internal admin and support](page-map.md#internal-admin-and-support) · [Shared configuration decisions · Q63–Q68](../00-grilling-decision-log.md#20-shared-configuration-review) · [Pinned configuration version · Q23](../00-grilling-decision-log.md#index-round-3-decisions) · [Bootstrap and startup configuration](../00-grilling-decision-log.md#32-phase-2-shared-packages) · [D-001](../01-decisions/D-001-product-name.md) · [D-009](../01-decisions/D-009-config-driven-runtime.md) · [D-022](../01-decisions/D-022-api-contract.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [D-024](../01-decisions/D-024-auth-adapter.md) · [Runtime configuration rationale](../02-adr/0002-config-driven-runtime.md)

**Done when.** Invalid config blocks use. Publishing and rolling back affects new jobs. Active and retried unfinished work use their recorded configuration version.

**Open or to verify.** Refine field schemas with the owning specs, including limits, catalog defaults and staged publication controls.

### Spec 19. Tenant data and storage contracts

**Depends on.** Spec 1.

**Covers.** Own Postgres schema and migration conventions, stable IDs, tenant policies, transactions, indexes, storage paths and lifecycle contracts. Feature specs define their domain invariants and this spec enforces common data boundaries. [Persistence decision](../01-decisions/D-023-persistence-and-storage.md) · [Data principles](data-model.md)

**Related sources.** [Persistence and versioned writes](persistence-contracts.md) · [Storage lifecycle](storage-lifecycle.md) · [Phase 3 approved decisions](../../.scratch/phase-3-database-and-storage/spec.md#implementation-decisions) · [Tenant isolation checks · Q28–Q29](../00-grilling-decision-log.md#index-round-4-decisions) · [Originals and temporary copies · Q36](../00-grilling-decision-log.md#index-round-5-decisions)

**Done when.** An empty database migrates successfully. The application role cannot read or write another tenant's records. Concurrent writes and retries respect the relevant version, integrity and idempotency rules.

**Open or to verify.** Finish the entity and schema catalog, query plans, backup retention and object cleanup behavior after the last reference.

### Spec 20. Internal API, events, and provider contracts

**Depends on.** Specs 1, 19.

**Covers.** Own the shared Fastify/oRPC/Zod contract, generated client and OpenAPI, error shapes, request context, SSE and replay, signed webhooks, idempotency and provider adapter contracts. [API contract](../01-decisions/D-022-api-contract.md) · [Error handling and recovery](error-handling.md) · [Jobs and progress](../01-decisions/D-026-jobs-and-progress.md)

**Related sources.** [API and job boundaries · Q4, Q8, Q19](../00-grilling-decision-log.md#13-techstack-round--settled) · [Typed errors, request context and HTTP](../00-grilling-decision-log.md#32-phase-2-shared-packages) · [D-012](../01-decisions/D-012-comments-transport.md)

**Done when.** Schema validation rejects malformed inputs, the client and API agree on the contract, duplicate events do not repeat side effects, and reconnect returns the correct current state.

**Open or to verify.** Specify request and event payloads with their feature owners. Verify provider fixtures against accepted contracts.

### Spec 21. Environments, deployment, and routing

**Depends on.** Specs 1, 16.

**Covers.** Define local, CI, staging and production environments, Cloudflare and Render deployments, DNS, TLS, route ownership, secret separation, caches and rollback. Keep the routine Render probe independent of Neon. [Hosting](../01-decisions/D-021-main-process-hosting.md) · [Frontend hosting](../01-decisions/D-020-frontend-frameworks.md)

**Related sources.** [Deployment split](../00-grilling-decision-log.md#28-phase-0-scope-and-billing-sign-off) · [Operator recovery · Q6](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [Isolated Neon and provider checks · Q28–Q30](../00-grilling-decision-log.md#index-round-4-decisions) · [Process-only liveness · Q47](../00-grilling-decision-log.md#17-paid-slides-launch-inputs-and-catalog-review) · [D-011](../01-decisions/D-011-two-processes.md) · [D-015](../01-decisions/D-015-toolchain.md) · [D-018](../01-decisions/D-018-runtime-languages.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [Main process boundary rationale](../02-adr/0004-main-process-memory-boundary.md)

**Done when.** A release deploys and rolls back on isolated staging. Workspace and guest responses follow their cache policies, and liveness leaves Neon idle.

**Open or to verify.** Confirm deploy credentials, environments, domains, hosting plan, probe URL and cadence before public launch.

### Spec 22. Application security and incident response

**Depends on.** Specs 1, 19, 20.

**Covers.** Specify tenant isolation, least privilege, credential handling, safe upload and URL boundaries, moderation of prompts and outputs, operational access review, abuse rate limits and incident response. Introduce reusable controls in `@acme/security` with their first real workflow. Spec 8 owns the source-ingestion workflow and its specialized URL handling. [Security](security.md) · [Repository rules](../../AGENTS.md#architecture-rules)

**Related sources.** [Internal admin and support](page-map.md#internal-admin-and-support) · [Defensive controls and audited access · Q115–Q117](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [API and database access checks · Q29](../00-grilling-decision-log.md#index-round-4-decisions) · [Customer-source handling · Q9](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [Authorization boundary](../00-grilling-decision-log.md#32-phase-2-shared-packages) · [D-006](../01-decisions/D-006-sharing-and-comments.md) · [D-022](../01-decisions/D-022-api-contract.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [D-024](../01-decisions/D-024-auth-adapter.md) · [D-026](../01-decisions/D-026-jobs-and-progress.md) · [D-032](../01-decisions/D-032-quality-gates.md) · [D-033](../01-decisions/D-033-ai-and-media-adapters.md)

**Done when.** Account, guest and staff access checks enforce their boundaries. Representative malformed or disallowed uploads and URLs fail safely. Production roles and incident response steps are reviewable.

**Open or to verify.** Agree incident owners, escalation and response targets. Prove moderation and defensive AI regressions with launch fixtures.

### Spec 23. Data privacy, retention, and account requests

**Depends on.** Specs 4, 19, 22.

**Covers.** Define customer data export and deletion through support, private referenced originals, 24-hour deletion of temporary processing copies, retention for published snapshots and backups, and telemetry privacy. [Source retention](import-export.md#source-retention) · [Observability decision](../01-decisions/D-031-observability-and-email.md)

**Related sources.** [Account and billing](page-map.md#account-and-billing) · [Account data requests · Q73](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [Original and temporary storage · Q36](../00-grilling-decision-log.md#index-round-5-decisions) · [Private source material · Q14](../00-grilling-decision-log.md#index-round-2-decisions) · [Storage lifecycle](storage-lifecycle.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [D-035](../01-decisions/D-035-share-analytics-implementation.md)

**Done when.** A test data request can be traced through verification, delivery or deletion. Cleanup removes expired temporary copies while preserving referenced private originals.

**Open or to verify.** Decide retention after the last deck reference, backup expiry and the timing and format of customer data requests.

### Spec 24. Support, moderation, and billing corrections

**Depends on.** Specs 5, 6, 14, 22.

**Covers.** Define the staffed support inbox, help content, guest report intake, audited billing corrections and limited job visibility. Allow authorized staff to suspend and restore guest access under the agreed ownership rule. [Launch support](product.md#launch-support-and-metrics) · [Report controls](security.md#shared-artifact-reports)

**Related sources.** [Internal admin and support](page-map.md#internal-admin-and-support) · [Guest sharing](page-map.md#guest-sharing) · [Support and help · Q73](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [Reports and staff disablement · Q8](../00-grilling-decision-log.md#index-round-1-decisions) · [Staff restoration · Q21](../00-grilling-decision-log.md#index-round-3-decisions) · [Refund handling · Q149](../00-grilling-decision-log.md#confirmed-decisions) · [Audited reversal · Q8](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [D-006](../01-decisions/D-006-sharing-and-comments.md) · [D-024](../01-decisions/D-024-auth-adapter.md) · [D-025](../01-decisions/D-025-billing.md)

**Done when.** A guest report reaches staff, a staff action records an audit trail, an owner cannot restore staff-disabled access, and billing corrections preserve ledger history.

**Open or to verify.** Assign support owners, response targets, routing and approved correction procedures.

### Spec 25. Transactional email and service communications

**Depends on.** Specs 4, 5 and 20 for the Brevo boundary and initial notices in Phase 7. Job notices in Phase 11 use spec 10.

**Covers.** Define applicable account, payment, job and security notices, delivery failures, and maintenance or service-status communications. Use Brevo through `@acme/email` for transactional email and maintain delivery and privacy boundaries. [Email decision](../01-decisions/D-031-observability-and-email.md)

**Related sources.** [Public website and help](page-map.md#public-website-and-help) · [Account and billing](page-map.md#account-and-billing) · [Brevo selection · Q51](../00-grilling-decision-log.md#19-catalog-decisions-q49q53) · [Renewal disclosures · Q7](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [D-024](../01-decisions/D-024-auth-adapter.md) · [D-025](../01-decisions/D-025-billing.md)

**Done when.** Approved test flows exercise required sends and failure states, and logs and mail content contain only the intended data.

**Open or to verify.** Finalize event triggers, wording, send ownership between providers and the application, sender identity and verified delivery.

### Spec 26. Launch markets, pricing, and finance

**Depends on.** Spec 2.

**Covers.** Set launch regions and currencies, plan pricing and allowances, unit economics and credit pack assumptions. Define merchant responsibilities, payouts, reporting and bookkeeping with Dodo as merchant of record. [Billing decision](../01-decisions/D-025-billing.md) · [Launch operations](product.md#launch-support-and-metrics)

**Related sources.** [Test catalog and country currency](../00-grilling-decision-log.md#28-phase-0-scope-and-billing-sign-off) · [Pricing intervals and pack expiry · Q38–Q42](../00-grilling-decision-log.md#index-round-6-decisions) · [Paid-term terms and reversals · Q7–Q8](../00-grilling-decision-log.md#29-customer-and-operator-readiness)

**Done when.** The supported market and currency list, price and allowance catalog, merchant responsibilities and reporting handoff are agreed and consistent with checkout.

**Open or to verify.** Confirm launch markets, exact commercial values, provider eligibility and finance ownership. Spec 5 can exercise approved test prices before the live catalog is final.

### Spec 27. Customer policies and launch review

**Depends on.** Spec 2 for review in Phase 0. Specs 23 and 26 inform the approved policies in Phase 14.

**Covers.** Own public terms, privacy, acceptable use, content rights, refund and cancellation disclosures and the launch review process. Route product-specific disclosures into signup and checkout. [Launch support](product.md#launch-support-and-metrics) · [Refund and cancellation rules](../01-decisions/D-025-billing.md#consequences)

**Related sources.** [Public website and help](page-map.md#public-website-and-help) · [Access and checkout](page-map.md#access-and-checkout) · [Customer support and data requests · Q73](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [Policy ownership](../00-grilling-decision-log.md#28-phase-0-scope-and-billing-sign-off) · [Public refund policy · Q149](../00-grilling-decision-log.md#confirmed-decisions) · [Renewal disclosures · Q7](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [D-025](../01-decisions/D-025-billing.md)

**Done when.** Approved policies are accessible at the appropriate public and customer entry points and match the actual checkout, support and data workflows.

**Open or to verify.** Assign policy and legal review owners, and confirm jurisdiction and launch-market requirements with spec 26.

### Spec 28. Capacity, monitoring, and recovery

**Depends on.** Specs 10, 21, 22.

**Covers.** Define browser and backend budgets, provider quotas, capacity and spend limits, operational logs and alerts, on-call ownership, backups and incident recovery. Account for Neon idle behavior and the separate converter allocation. [Neon budget](../01-decisions/D-023-persistence-and-storage.md#neon-free-compute-budget) · [Observability decision](../01-decisions/D-031-observability-and-email.md)

**Related sources.** [Capacity and generation limits · Q117](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Recovery and outage handling · Q6, Q10, Q12](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [External telemetry · Q52, Q54](../00-grilling-decision-log.md#19-catalog-decisions-q49q53) · [D-010](../01-decisions/D-010-browser-first.md) · [D-011](../01-decisions/D-011-two-processes.md) · [D-021](../01-decisions/D-021-main-process-hosting.md) · [D-023](../01-decisions/D-023-persistence-and-storage.md) · [D-026](../01-decisions/D-026-jobs-and-progress.md)

**Done when.** Staging exercises restart and outage recovery, confirms a usable restored database, and produces measurable baseline capacity and cost evidence.

**Open or to verify.** Set performance, memory, provider spend, recovery and alert thresholds from measured staging evidence.

### Spec 29. Launch acceptance and readiness

**Depends on.** Specs 3–15 for the paid staging journey in Phase 13. The Phase 15 release review also uses the quality, deployment, security, privacy, support, communications, policy, recovery and analytics evidence from specs 17, 21–25 and 27–30.

**Covers.** Own the integrated staging rehearsal, acceptance evidence, browser and export verification, operational rollback, backup restore and release decision. [Public launch rehearsal](testing.md#public-launch-rehearsal)

**Related sources.** [Staging launch acceptance · Q70–Q72](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [First implementation milestone · Q119](../00-grilling-decision-log.md#user-decisions-on-q90q120) · [Reviewable acceptance · Q32](../00-grilling-decision-log.md#index-round-4-decisions) · [Provider payment and browsers · Q35, Q37](../00-grilling-decision-log.md#index-round-5-decisions) · [Usability and recovery rehearsal · Q11–Q12](../00-grilling-decision-log.md#29-customer-and-operator-readiness) · [D-013](../01-decisions/D-013-evidence-grading.md) · [D-032](../01-decisions/D-032-quality-gates.md)

**Done when.** A new owner signs up, completes a provider-approved test payment, generates and edits a deck, exports in every approved format, and publishes a link a guest can view and comment on. Verify supported devices and recovery before opening signup.

**Open or to verify.** Record unresolved evidence and release blockers as they are found, including provider access and missing fidelity fixtures.

### Spec 30. Launch analytics

**Depends on.** Specs 5, 10, 13, 14.

**Covers.** Define checkout completion, time to first export or share, generation failure rate and cost per completed deck including failed attempts. Define aggregation, cohort and privacy rules with hosted PostHog. Coordinate opt-in aggregate guest view counts with sharing. [Launch metrics](product.md#launch-support-and-metrics) · [Share analytics](sharing-comments.md#analytics)

**Related sources.** [First-month operational metrics · Q74](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [Aggregate guest analytics · Q143](../00-grilling-decision-log.md#confirmed-decisions) · [Per-artifact analytics · Q68](../00-grilling-decision-log.md#20-shared-configuration-review) · [D-006](../01-decisions/D-006-sharing-and-comments.md) · [D-031](../01-decisions/D-031-observability-and-email.md) · [D-035](../01-decisions/D-035-share-analytics-implementation.md)

**Done when.** Test checkout, generation and export or publication produce traceable metric inputs once. The cost calculation includes failed attempts and guest analytics expose only the approved aggregate.

**Open or to verify.** Define event names, attribution and windows. Confirm consent and retention rules before enabling production collection.

## Data ownership

These are logical records. Spec 19 owns schema conventions, migrations, isolation and transaction rules. Feature owners below define the data's meaning and lifecycle.

| Records | Owning specs |
|---|---|
| Internal users, provider identity mapping, preferences and session linkage | 4, 19 |
| Subscriptions, entitlements, credit grants, reservations, settlement ledger and billing events | 5, 6, 19, 20 |
| Chats, artifacts, ordered slide IDs, editable content and saved revisions | 7, 11, 12, 19 |
| Original files, extracted sources, citations, reusable media, themes, templates and brand kits | 8, 9, 19, 23 |
| Durable jobs and provider attempts, progress and recovery state, and outbox events when applicable | 10, 19, 20 |
| Versioned runtime settings, publication state and audit history | 18, 19 |
| Published snapshots, share grants, comments and opt-in aggregate views | 14, 19, 30 |
| Generated exports and temporary processing objects | 13, 19, 23 |
| Guest reports, moderation and billing correction audit records | 24, 19 |
| Transactional message delivery records and product measurement inputs | 25, 30 |

[Data principles](data-model.md#graded-rules) · [Configuration reference](config-reference.md#rules) · [Persistence decision](../01-decisions/D-023-persistence-and-storage.md)

## Analytics and instrumentation

Spec 30 owns definitions and reporting. These are required metrics and their source signals. Exact event names and payloads belong to the analytics contract.

| Metric or signal | Source |
|---|---|
| Checkout completion | Checkout start and verified payment outcome from specs 3 and 5. |
| Time to first export or share | First generation request in spec 10 to first successful export or publication in specs 13 and 14. Spec 30 defines aggregation. |
| Generation failure rate | Terminal generation results and attempts from spec 10. |
| Cost per completed deck | Confirmed provider cost and failed attempts from specs 6 and 10, separate from the customer's charged credits. |
| Opt-in guest views | Aggregate views subject to the share grant and analytics setting from spec 14. |

[Launch metrics](product.md#launch-support-and-metrics) · [Share analytics](sharing-comments.md#analytics) · [Observability decision](../01-decisions/D-031-observability-and-email.md)

## Quality and operational risks

| Area | Required control or evidence | Owning specs |
|---|---|---|
| Build and dependency integrity | Frozen install, required repo checks, local full Stryker evidence, and approved provider fakes at external boundaries. | 1, 16, 17 |
| Tenant and guest isolation | Application-role RLS, API permissions, private sources and published snapshot separation, and guest revocation. | 4, 14, 19, 22 |
| Financial correctness | Verified provider events, concurrent settlement tests and exact ledger, reservation and entitlement assertions. | 5, 6, 17 |
| Layout and output loss | Visual and structural fixtures for clipping, charts, font fidelity, editable PPTX and offline HTML. Evidence from the supplied prototype assets is pending. | 8, 11, 12, 13 |
| Provider outage or ambiguous result | Bounded calls, restart and reconnect recovery, durable job state, and reconciliation before eligible retry. | 10, 20, 28 |
| Responsive and accessible editing | Keyboard, touch, screen-reader and browser checks. Verify the initial deck languages across editing and exports before offering them. | 11–15, 29 |
| Accidental compute and spend | Process-only liveness, isolated staging checks, no routine CI against hosted Neon, and usage and capacity monitoring. | 17, 21, 28 |
| Privacy and abuse | 24-hour processing-copy cleanup, private referenced originals, prompt and output moderation, audit controls and guest reporting. | 22, 23, 24 |

## Launch exit criteria

| Check | Evidence owner |
|---|---|
| Signup, provider-approved test payment and confirmed entitlement and credit grant work in staging. | 3–6, 29 |
| A2UI intake, outline approval, live slide writing, reconnect and eligible retry work on a paid account. | 6–10, 29 |
| Manual editing, save and undo, mobile and desktop editing, and supported-language rendering work. Verify iPhone Safari, Android Chrome and current desktop Chrome, Edge, Firefox and Safari. | 11, 12, 15, 29 |
| Editable PPTX, deck PDF, per-slide PNG and offline HTML pass output checks. A guest can view and comment on the published deck; link settings, expiry and revocation are verified. | 13, 14, 29 |
| Support handles guest reports and financial corrections. Approved policies and disclosures match the live signup, payment and data workflows. | 23–27, 29 |
| The app rolls back in staging. A database backup restores and the team reconciles payments, credit holds, revoked links and deletions before reopening affected flows. | 17, 21, 28, 29 |
| Five guided first-deck sessions produce evidence on substantive edits, exports or shares, friction and rework for release review. | 2, 29 |
| Launch metrics produce auditable inputs and respect the guest analytics and privacy settings. | 23, 29, 30 |

[Public launch rehearsal](testing.md#public-launch-rehearsal) · [Launch browsers](testing.md#launch-browsers)

## Open decisions and deferred scope

| Decision or evidence gap | Owning specs | Needed by | Source |
|---|---|---|---|
| Test catalog and final prices, limits, markets, currencies and pack lifetime | 5, 6, 26 | Phase 0 draft approved, Phase 7 validates test values and country currency, Phase 14 finalizes the launch catalog | [Billing](../01-decisions/D-025-billing.md#consequences) |
| Settlement when failed-job cost is unknown or when a cancelled job has missing usage | 6, 10 | Phase 11 before enabling affected jobs | [Q43 follow-up](../00-grilling-decision-log.md#index-round-6-decisions) |
| Source handlers, remaining input limits, web search, and optional screenshot comparison | 8 | Phase 10 for the supported intake scope | [Open V1 details](../feature.md#v1-details-still-open) · [Q24](../00-grilling-decision-log.md#index-round-4-decisions) |
| Generated-image provider and usage reporting | 10 | Phase 11 | [AI adapter decisions](../01-decisions/D-033-ai-and-media-adapters.md) |
| Initial deck languages, editable PPTX import and fidelity fixtures | 8, 11, 12 | Phase 12 for editing and Phase 13 for export evidence | [Open V1 details](../feature.md#v1-details-still-open) · [Verification](testing.md) |
| Authenticated converter, editable PPTX export and standalone HTML evidence | 8, 13, 17, 29 | Phase 13 for the paid staging milestone | [Import and export](import-export.md) |
| Retention after the final source reference, backup expiry and customer data request details | 23 | Phase 14 | [Source retention](import-export.md#source-retention) |
| Staging access, DNS, hosting profile, health probe and cadence | 21 | Phase 5 for staging and Phase 15 for the production profile | [Hosting](../01-decisions/D-021-main-process-hosting.md) |
| Incident owners, response targets, operating budgets and launch decision | 22, 28, 29 | Phase 15 | [Launch rehearsal](testing.md#public-launch-rehearsal) |


Docs, Sheets, Markdown and a standalone PDF product are outside Slides V1. Deferred items also include multi-user editing and teams, native apps, direct media transcription, named external import integrations, whole-deck translation, multi-deck generation, narrated video, a public API and MCP. The complete defer list stays in the feature inventory. [Outside V1](../feature.md#outside-v1)

The adopted Slides stack governs this plan. Use Oxfmt, TanStack Router and in-process jobs. Run full Stryker locally and record the result in the pull request. Choose feature-specific packages and providers when the owning spec needs them. [Slides stack](tech-stack.md#a-adopted) · [Stack reconciliation](tech-stack.md#d-review-of-the-supplied-saas-stack-catalog)

## V1 coverage

| Source area | Primary owning specs |
|---|---|
| Foundation and first implementation | 1, 15–22 |
| Product scope, public discovery and onboarding | 2, 3 |
| Accounts, billing and credits | 4–6, 26 |
| Inputs and research | 8 |
| AI deck creation and live progress | 9, 10, 12, 18 |
| Editing, library and presenting | 7, 11, 12, 15 |
| Sharing and downloads | 13, 14 |
| Administration, support and launch operations | 17–30 |
| Open V1 decisions and explicit deferrals | The [open decisions above](#open-decisions-and-deferred-scope) and the [feature inventory](../feature.md#outside-v1). |

Trace requirements using the existing graded decision IDs and the headings in the Slides feature inventory. Record implementation evidence in the verification spec. [Decision register](../01-decisions/README.md) · [Verified evidence](testing.md#verified-evidence)

The research audit used exact-duplicate handling and archived stack material from other projects. These decisions document which evidence informed the plan. [D-014](../01-decisions/D-014-dedupe.md) · [D-034](../01-decisions/D-034-out-of-scope-stack-evidence.md) · [Evidence registry](../04-evidence/registry.md)
