# Lectern roadmap

**16 build phases and 30 specifications.** Start with [Phase 0](#phase-0-decide-scope-and-prepare-provider-access), then build the runnable project in [Phase 1](#phase-1-monorepo-and-quality-baseline). The [specification index](#specification-index) preserves the original spec numbers and links to their detailed scope and acceptance criteria.

Use the [phase records](README.md#phase-records) for decisions, requirements and tickets. Phase numbers set the build order. Spec numbers identify contracts shared across phases. The [product](product.md) sets launch scope, the [page map](../.scratch/phase-8-public-website-and-onboarding/spec.md#public-website-and-help) covers routes and [testing](testing.md) records evidence. Follow each spec's source links for original answers, corrections and [architectural rationale](adr/README.md).

## Build workflow

Run phases 0–15 in order. Record the revision, environment and result for each gate before starting implementation in the next phase. Provider account setup, policy review, design preparation and email copy can progress during earlier phases. Their implementation and verification stay in the scheduled phase.

- **Phase 5** completes the scaffold with a staging smoke run. [Application scaffold](../.scratch/phase-5-environments-ci-and-staging/spec.md#application-scaffold-and-shared-foundations)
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
| 5 | [Environments, CI and staging skeleton](#phase-5-environments-ci-and-staging-skeleton) | 1, 4, 17, 21, 22 |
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

[Specification](../.scratch/phase-0-scope-and-readiness/spec.md) · [Decisions](../.scratch/phase-0-scope-and-readiness/decisions.md)

**Goal.** Sign off the paid Slides V1 scope and identify what each phase needs before it starts.

**Specs.** 2, 24, 26, 27.

**Gate.** The V1 scope and draft test catalog are agreed. Each provider has an owner, status and phase when its access will be needed. Record absent sandboxes and the approved fixture or documented contract used until live verification is possible.

**Result.** Passed on 2026-12-16 in the local planning workspace. The signed-off scope, catalog and provider ownership are in the [Phase 0 readiness record](../.scratch/phase-0-scope-and-readiness/spec.md#phase-0-scope-and-provider-readiness). Live provider checks are due in their assigned phases.

### Phase 1. Monorepo and quality baseline

[Specification](../.scratch/phase-1-monorepo-and-quality-baseline/spec.md) · [Decisions](../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md)

**Goal.** A clean checkout installs, builds, checks and starts the application locally.

**Specs.** 1, 16, 17.

**Gate.** A clean checkout installs with the frozen lockfile, builds and starts all three local apps. The pull request that completes Phase 1 passes the full required quality gate, including the real-stack smoke test. Keep each pull request under 400 changed lines of non-generated code.

**Result.** Complete. The local build and three-app browser smoke passed, along with the shared quality checks, coverage and mutation evidence, and all 31 UI, accessibility and Lighthouse checks. Phases 1–4 reached `main` through [PR #1](https://github.com/Neumaan/Lectern/pull/1). [Phase 1 verification](testing.md#phase-1-tooling)

### Phase 2. Shared packages

[Specification](../.scratch/phase-2-shared-packages/spec.md) · [Decisions](../.scratch/phase-2-shared-packages/decisions.md)

**Goal.** Establish shared configuration, request and UI boundaries before feature code uses them.

**Specs.** 1, 15, 18, 20, 22.

**Packages.** Add `@acme/config`, `@acme/errors`, `@acme/http`, `@acme/api-contract`, `@acme/ids`, `@acme/authz`, `@acme/artifacts` and `@acme/ui`. Reuse `@acme/logger`. Implement the contracts and behavior needed by their first consumers or meaningful contract tests. The owning feature specs extend those packages as their workflows arrive. [Phase 2 package inventory](../.scratch/phase-2-shared-packages/spec.md#phase-2-package-inventory)

**Gate.** The workspace receives validated public settings from Fastify through the typed contract. Workspace bootstrap and `/healthz` work with the database absent. Malformed input returns the shared error shape, and missing required environment settings block startup without revealing secret values. Demonstrate safe English error messages, request correlation, and bounded retries. [Error handling and recovery](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#error-handling-and-recovery)

**Result.** Complete. The built browser suite passed with Postgres stopped, and the shared UI passed its Storybook browser tests. See the local workspace and component catalog in the [preview guide](../.scratch/phase-1-monorepo-and-quality-baseline/spec.md#local-startup-and-smoke-test). Customer sign-in starts in [Phase 6](#phase-6-accounts-access-and-security-baseline). [Phase 2 verification](testing.md#phase-2-shared-packages)

### Phase 3. Database and storage

[Specification](../.scratch/phase-3-database-and-storage/spec.md) · [Decisions](../.scratch/phase-3-database-and-storage/decisions.md)

**Goal.** Establish tenant isolation, migrations and the storage lifecycle.

**Specs.** 1, 19, 22, 23.

**Gate.** An empty local database migrates cleanly. The first real insert returns a database-generated UUIDv7. Application-role tests prove both reads and writes stay within the tenant. Concurrent updates to versioned records reject stale writes.

**Result.** Complete. All four live Postgres 18 acceptance tests and migration lint passed. Phase 5 owns the hosted database and object-storage smoke tests. [Phase 3 verification](testing.md#phase-3-database-and-storage)

### Phase 4. API foundation and runtime configuration

[Specification](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md) · [Decisions](../.scratch/phase-4-api-foundation-and-runtime-configuration/decisions.md)

**Goal.** Establish reusable request, event and settings behavior before integrating customer workflows.

**Specs.** 1, 18, 20, 22.

**Gate.** Malformed input fails validation, duplicate events cause no duplicate effects, and reconnect restores the expected test state. Invalid config cannot publish, and a retained configuration version remains available after rollback.

**Result.** Complete on `stage` (live Docker Postgres 18 `pnpm db:verify:pg` 4/4, Schemathesis `4.36.5` 10/10 operations / 3,738 generated cases passed, `oasdiff v1.46.0` breaking check 0 changes against aligned baseline, Playwright E2E 19/19, full `pnpm check`/`knip`/`dup`/`deps:check`/`db:squawk`/`security:check`). Merged into `main` at `363595d`. [Phase 4 verification](testing.md#phase-4-api-foundation-and-runtime-configuration)

### Phase 5. Environments, CI and staging skeleton

[Specification](../.scratch/phase-5-environments-ci-and-staging/spec.md) · [Decisions](../.scratch/phase-5-environments-ci-and-staging/decisions.md)

**Goal.** Run the same application foundation locally, in CI and in isolated staging.

**Specs.** 1, 4, 17, 21, 22.

**Gate.** On one revision, clean checkout, local startup, the typed API request, tenant isolation, required CI checks, deployment smoke, operator recovery and rollback all pass. Verify that Neon stays suspended for at least 30 minutes of periodic liveness. Missing live evidence blocks completion. The temporary GitHub Free exception covers server enforcement only. Hooks, passing checks and promotion PRs remain mandatory. [Phase 5 verification and exceptions](../.scratch/phase-5-environments-ci-and-staging/decisions.md#34-phase-5-environments-ci-and-staging-skeleton)

### Phase 6. Accounts, access and security baseline

[Specification](../.scratch/phase-6-accounts-and-access/spec.md) · [Decisions](../.scratch/phase-6-accounts-and-access/decisions.md)

**Goal.** Customers can sign in and every protected request enforces its access policy.

**Specs.** 4, 15, 18, 22.

**Gate.** A customer can sign in both ways, recover access and reload saved preferences. Expired sessions cannot read private records. Unprivileged staff requests cannot publish configuration or perform staff actions.

### Phase 7. Billing, credit wallet and transactional email

[Specification](../.scratch/phase-7-billing-and-credits/spec.md) · [Decisions](../.scratch/phase-7-billing-and-credits/decisions.md)

**Goal.** A verified payment grants access and credits exactly once.

**Specs.** 5, 6, 20, 25, 26.

**Gate.** A provider-approved test payment grants the exact entitlement and credits. Replay changes no finalized state. Concurrent settlement tests prove the agreed balances and ledger entries, and test notifications have a single owner.

### Phase 8. Public website and onboarding

[Specification](../.scratch/phase-8-public-website-and-onboarding/spec.md) · [Decisions](../.scratch/phase-8-public-website-and-onboarding/decisions.md)

**Goal.** Guide a new customer from public pricing to the first creation screen.

**Specs.** 3, 15.

**Gate.** A first-time staging customer can reach checkout and then the guided creation screen after confirmed payment. Pending and failed payments remain on checkout return.

### Phase 9. Chats, artifacts and library

[Specification](../.scratch/phase-9-chats-artifacts-and-library/spec.md) · [Decisions](../.scratch/phase-9-chats-artifacts-and-library/decisions.md)

**Goal.** A customer can persist and reopen the containers that generation will use.

**Specs.** 7, 19.

**Gate.** Chats reopen with or without artifacts. Library routes survive chat archival, deletion respects the lifecycle, and a duplicate is private and independent.

### Phase 10. Sources, themes and brand kits

[Specification](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md) · [Decisions](../.scratch/phase-10-sources-themes-and-brand-kits/decisions.md)

**Goal.** Produce reliable evidence and reusable design inputs for generation.

**Specs.** 8, 9, 22, 23.

**Gate.** Representative inputs yield traceable evidence and supported assets. Invalid inputs fail safely, temporary copies follow retention rules, and brand and template conflicts produce an explicit decision state.

### Phase 11. Slide format and AI workflow

[Specification](../.scratch/phase-11-slide-format-and-ai-workflow/spec.md) · [Decisions](../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md)

**Goal.** Generate valid slides with real progress and durable job recovery.

**Specs.** 6, 9, 10, 12, 18, 25.

**Gate.** On staging, a paid owner resolves an applicable conflict, approves an outline and estimate, receives valid slide previews, and can reconnect or cancel. A controlled restart recovers eligible jobs while completed slides, recorded settings and credit settlement remain consistent.

### Phase 12. Editor, presenter and fidelity

[Specification](../.scratch/phase-12-editor-presenter-and-fidelity/spec.md) · [Decisions](../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md)

**Goal.** Customers can edit, save, restore and present valid slides across supported devices.

**Specs.** 8, 9, 11, 12, 15.

**Gate.** Supported devices can edit, reload, undo, handle stale writes and present. Regression fixtures catch layout failures and preserve verified values across editing and export inputs.

### Phase 13. Exports, publishing and guest comments

[Specification](../.scratch/phase-13-exports-publishing-and-comments/spec.md) · [Decisions](../.scratch/phase-13-exports-publishing-and-comments/decisions.md)

**Goal.** Prove the first complete paid Slides workflow in staging.

**Specs.** 13, 14, 15, 21, 22, 29.

**Gate.** One staging revision passes the full paid journey, each export opens in its target and offline HTML opens without network access. Sharing permissions, expiry and revocation take effect. This is the first product milestone.

### Phase 14. Privacy, support, policies and analytics

[Specification](../.scratch/phase-14-privacy-support-and-analytics/spec.md) · [Decisions](../.scratch/phase-14-privacy-support-and-analytics/decisions.md)

**Goal.** Finish the launch operations a real customer will depend on.

**Specs.** 23, 24, 26, 27, 30.

**Gate.** A test data request and guest report are traceable end to end. Support and finance have approved operating flows, public policies match them, and the agreed analytics inputs are recorded once.

### Phase 15. Capacity, monitoring, acceptance and launch

[Specification](../.scratch/phase-15-launch-readiness/spec.md) · [Decisions](../.scratch/phase-15-launch-readiness/decisions.md)

**Goal.** Verify the launch candidate and recovery procedures before opening signup.

**Specs.** 17, 22, 28, 29.

**Gate.** The launch exit criteria pass for the release candidate, rollback and restore evidence is recorded, and the release review approves opening public signup.

## Specification index

| No. | Specification | Phases | Coverage |
|---:|---|---|---|
| 1 | [Application scaffold and shared foundations](../.scratch/phase-5-environments-ci-and-staging/spec.md#spec-1-application-scaffold-and-shared-foundations) | 1, 2, 3, 4, 5 | Workspace and local startup, web and API entry points, shared UI and service packages, configuration, tenant data and storage, CI, and staging deployment. |
| 2 | [V1 scope and positioning](../.scratch/phase-0-scope-and-readiness/spec.md#spec-2-v1-scope-and-positioning) | 0 | Lectern's product direction, launch audience, paid access, public site scope and release boundaries. |
| 3 | [Public website and first-run onboarding](../.scratch/phase-8-public-website-and-onboarding/spec.md#spec-3-public-website-and-first-run-onboarding) | 8 | Public pages, pricing and sign-up entry points, navigation, and the route from confirmed checkout to the first deck. |
| 4 | [Accounts, settings, and access](../.scratch/phase-6-accounts-and-access/spec.md#spec-4-accounts-settings-and-access) | 5, 6 | Email and Google sign-in, recovery, sessions, profile, preferences, and access for owners, guests, and staff. |
| 5 | [Plans, subscriptions, and checkout](../.scratch/phase-7-billing-and-credits/spec.md#spec-5-plans-subscriptions-and-checkout) | 7 | Three paid tiers, annual pricing, monthly credit grants, checkout, receipts, renewals, cancellation, and paid access expiry. |
| 6 | [Credit wallet and settlement](../.scratch/phase-7-billing-and-credits/spec.md#spec-6-credit-wallet-and-settlement) | 7, 11 | Estimates and approval, credit holds, purchased packs and expiry, ledger entries, and charges for completed, failed, or cancelled AI work. |
| 7 | [Chat, artifacts, and deck library](../.scratch/phase-9-chats-artifacts-and-library/spec.md#spec-7-chat-artifacts-and-deck-library) | 9 | Chat persistence and archival, library search and reopening, duplication with fresh IDs, deletion, and `/:chatId/:artifactId/:contentId`. |
| 8 | [Source intake, research, and citations](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#spec-8-source-intake-research-and-citations) | 10, 12 | Uploads, URLs, web research, input limits, Xberg PDF ingestion, DocConv screenshot OCR, PowerPoint extraction, and citations. |
| 9 | [Themes, templates, and brand kits](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#spec-9-themes-templates-and-brand-kits) | 10, 11, 12 | Creative and Template flows, starter designs, reusable brand rules, PowerPoint theme import, and A2UI conflict resolution. |
| 10 | [AI workflow and job recovery](../.scratch/phase-11-slide-format-and-ai-workflow/spec.md#spec-10-ai-workflow-and-job-recovery) | 11 | A2UI clarification, outline approval, model and image providers, live progress, cancellation, retries, and recovery after reconnect or restart. |
| 11 | [Slides editor, AI revisions, and presenter](../.scratch/phase-12-editor-presenter-and-fidelity/spec.md#spec-11-slides-editor-ai-revisions-and-presenter) | 12 | Canvas controls, text, media, tables and charts, Ask Deck, AI slide insertion, autosave, undo, version restore, and presentation. |
| 12 | [Slide rendering and fidelity](../.scratch/phase-12-editor-presenter-and-fidelity/spec.md#spec-12-slide-rendering-and-fidelity) | 11, 12 | Restricted HTML and CSS, fonts, assets, chart accuracy, clipping and overlap checks, layout repair, and fidelity fixtures. |
| 13 | [Exports and downloads](../.scratch/phase-13-exports-publishing-and-comments/spec.md#spec-13-exports-and-downloads) | 13 | Editable PowerPoint, deck PDF, per-slide PNG and offline HTML, including revision selection, access rules, and fallback disclosures. |
| 14 | [Publishing, sharing, and guest comments](../.scratch/phase-13-exports-publishing-and-comments/spec.md#spec-14-publishing-sharing-and-guest-comments) | 13 | `/:artifactId/:contentId`, whole-deck publication, one active share grant, comments, expiry, revocation, and guest downloads. |
| 15 | [Design system and accessibility](../.scratch/phase-2-shared-packages/spec.md#spec-15-design-system-and-accessibility) | 2, 6, 8, 12, 13 | Components, design tokens, screen states, responsive layouts, keyboard and screen-reader behavior, localization, and interface copy. |
| 16 | [Developer setup and engineering workflow](../.scratch/phase-1-monorepo-and-quality-baseline/spec.md#spec-16-developer-setup-and-engineering-workflow) | 1 | Tooling, local startup, fixtures and resets, workspace commands, debugging, hooks, code review, and release handoff. |
| 17 | [Test harness and CI](../.scratch/phase-5-environments-ci-and-staging/spec.md#spec-17-test-harness-and-ci) | 1, 5, 15 | Unit, integration and browser tests, PGlite and Postgres, approved provider fakes, fixtures, and locally recorded mutation evidence. |
| 18 | [Runtime configuration and admin controls](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#spec-18-runtime-configuration-and-admin-controls) | 2, 4, 6, 11 | Settings validation, staff permissions, publication, rollback, audit history, and configuration versions for active jobs and retries. |
| 19 | [Tenant data and storage contracts](../.scratch/phase-3-database-and-storage/spec.md#spec-19-tenant-data-and-storage-contracts) | 3, 9 | Entity schemas, row-level security, keys, transactions, indexes, migrations, job and billing records, and object storage. |
| 20 | [Internal API, events, and provider contracts](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#spec-20-internal-api-events-and-provider-contracts) | 2, 4, 7 | Typed endpoints, validation and errors, stream and reconnect events, signed webhooks, idempotency, and adapter contracts. |
| 21 | [Environments, deployment, and routing](../.scratch/phase-5-environments-ci-and-staging/spec.md#spec-21-environments-deployment-and-routing) | 5, 13 | Local, CI, staging, and production environments, Render and Cloudflare deployment, DNS, TLS, routing, caching, and rollback. |
| 22 | [Application security and incident response](../.scratch/phase-6-accounts-and-access/spec.md#spec-22-application-security-and-incident-response) | 2, 3, 4, 5, 6, 10, 13, 15 | Tenant isolation, secret handling, safe uploads and URLs, AI safeguards, access reviews, and security incident response. |
| 23 | [Data privacy, retention, and account requests](../.scratch/phase-14-privacy-support-and-analytics/spec.md#spec-23-data-privacy-retention-and-account-requests) | 3, 10, 14 | Data export and deletion, source and snapshot retention, 24-hour temporary-file cleanup, telemetry privacy, and backup expiry. |
| 24 | [Support, moderation, and billing corrections](../.scratch/phase-14-privacy-support-and-analytics/spec.md#spec-24-support-moderation-and-billing-corrections) | 0, 14 | Help center, support inbox, issue escalation, guest reports, audited billing corrections, and staff suspension or restoration of guest access. |
| 25 | [Transactional email and service communications](../.scratch/phase-7-billing-and-credits/spec.md#spec-25-transactional-email-and-service-communications) | 7, 11 | Account and payment email, job and security notices, delivery failures, maintenance notices, and service status updates. |
| 26 | [Launch markets, pricing, and finance](../.scratch/phase-7-billing-and-credits/spec.md#spec-26-launch-markets-pricing-and-finance) | 0, 7, 14 | Launch regions and currencies, pricing and cost assumptions, merchant responsibilities, payouts, and financial reporting. |
| 27 | [Customer policies and launch review](../.scratch/phase-14-privacy-support-and-analytics/spec.md#spec-27-customer-policies-and-launch-review) | 0, 14 | Terms, privacy, acceptable use, content rights, refund and cancellation disclosures, and legal review. |
| 28 | [Capacity, monitoring, and recovery](../.scratch/phase-15-launch-readiness/spec.md#spec-28-capacity-monitoring-and-recovery) | 15 | Performance and spend limits, provider quotas, logs and alerts, on-call ownership, backups, and outage recovery. |
| 29 | [Launch acceptance and readiness](../.scratch/phase-15-launch-readiness/spec.md#spec-29-launch-acceptance-and-readiness) | 13, 15 | Staging signup and test payment, the full paid deck workflow, supported browsers, exports, guest access, rollback, and restore. |
| 30 | [Launch analytics](../.scratch/phase-14-privacy-support-and-analytics/spec.md#spec-30-launch-analytics) | 14 | Checkout completion, time to first export or share, generation failure rate, and cost per completed deck. |

Use the phase gates to sequence the work. The dependencies in each linked specification apply to the relevant part of a spec. For example, the Phase 2 UI foundation supports account screens in Phase 6, and later phases extend and verify the design system.

See [data ownership](architecture.md#data-ownership), [analytics](../.scratch/phase-14-privacy-support-and-analytics/spec.md#analytics-and-instrumentation) and [operational risks](testing.md#quality-and-operational-risks) for shared requirements.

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
| Test catalog and final prices, limits, markets, currencies and pack lifetime | 5, 6, 26 | Phase 0 draft approved, Phase 7 validates test values and country currency, Phase 14 finalizes the launch catalog | [Billing](../.scratch/phase-7-billing-and-credits/decisions.md#consequences) |
| Settlement when failed-job cost is unknown or when a cancelled job has missing usage | 6, 10 | Phase 11 before enabling affected jobs | [Q43 follow-up](archive/research/early-grilling.md#index-round-6-decisions) |
| Source handlers, remaining input limits, web search, and optional screenshot comparison | 8 | Phase 10 for the supported intake scope | [Open V1 details](product.md#v1-details-still-open) · [Q24](archive/research/early-grilling.md#index-round-4-decisions) |
| Generated-image provider and usage reporting | 10 | Phase 11 | [AI adapter decisions](../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-033--ai-and-media-adapters) |
| Initial deck languages, editable PPTX import and fidelity fixtures | 8, 11, 12 | Phase 12 for editing and Phase 13 for export evidence | [Open V1 details](product.md#v1-details-still-open) · [Verification](testing.md) |
| Authenticated converter, editable PPTX export and standalone HTML evidence | 8, 13, 17, 29 | Phase 13 for the paid staging milestone | [Import and export](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#import-and-export) |
| Retention after the final source reference, backup expiry and customer data request details | 23 | Phase 14 | [Source retention](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#source-retention) |
| Base domain, live staging verification and production hosting profile | 4, 21 | Phase 5 for DNS, HTTPS and staging access evidence. Phase 15 for production hosting | [Staging decisions](../.scratch/phase-5-environments-ci-and-staging/decisions.md#34-phase-5-environments-ci-and-staging-skeleton) |
| Incident owners, response targets, operating budgets and launch decision | 22, 28, 29 | Phase 15 | [Launch rehearsal](testing.md#public-launch-rehearsal) |


Docs, Sheets, Markdown and a standalone PDF product are outside Slides V1. Deferred items also include multi-user editing and teams, native apps, direct media transcription, named external import integrations, whole-deck translation, multi-deck generation, narrated video, a public API and MCP. The complete defer list stays in the feature inventory. [Outside V1](product.md#outside-v1)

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
| Open V1 decisions and explicit deferrals | The [open decisions above](#open-decisions-and-deferred-scope) and the [feature inventory](product.md#outside-v1). |

Trace requirements using the existing graded decision IDs and the headings in the Slides feature inventory. Record implementation evidence in the verification spec. [Historical ID lookup](archive/research/decision-sources.md) · [Verified evidence](testing.md#verified-evidence)

The research audit used exact-duplicate handling and archived stack material from other projects. These decisions document which evidence informed the plan. [D-014](../.scratch/phase-0-scope-and-readiness/decisions.md#d-014--exact-duplicates-removed-by-hash) · [D-034](../.scratch/phase-0-scope-and-readiness/decisions.md#d-034--out-of-scope-stack-evidence) · [Evidence registry](archive/research/registry.md)
