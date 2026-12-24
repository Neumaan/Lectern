# Phase 4 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## 33. Phase 4 API foundation and runtime configuration

### Round 1 decisions

- **Q2.** Public bootstrap and process liveness leave Neon idle. Serve the last validated published public projection while Postgres is unavailable. Use validated deployment settings on an installation that has never published. Return a typed unavailable error when an installation has published and its public projection cannot be recovered. Invalid stored settings block their use, and administrative writes require the authoritative store. Keep routine development and test traffic off hosted Neon to preserve the 100 CU-hour monthly project budget. [Configuration reference](spec.md#configuration-reference) · [Neon budget](../phase-3-database-and-storage/decisions.md#neon-free-compute-budget)
- **Q3–Q4.** Build the configuration commands and shared staff permission policy. Prove them in an explicitly enabled local harness with a server-supplied actor and denial cases. Deployed operator access and `/admin/config` follow verified staff identity in Phase 6. Validate and review a complete candidate against the active version before publishing. Require reload after a competing publication changes that version. Saved drafts and approval queues are outside the Phase 4 workflow. [Runtime configuration](spec.md#spec-18-runtime-configuration-and-admin-controls)
- **Q5.** Rollback creates a new published settings version from a retained version after validation under the current schema. Record the actor, prior active version, source version, resulting version and reason in the audit history. Existing work and retries of unfinished work can still resolve their original version. [Glossary](../../GLOSSARY.md) · [Configuration rules](spec.md#rules)
- **Q6.** Use configuration publication as the real idempotent operation in the local API proof. Commit the version, audit entry and replay receipt together. Prove concurrent duplicates, changed input and revoked permissions. The first workflow that delivers an event to a consumer owns its outbox and dispatcher. [Persistence contracts](../phase-3-database-and-storage/spec.md#persistence-replay-and-outbox-contracts)
- **Q7–Q8.** Prove the signed webhook boundary with an approved local fixture, original request bytes and a durable effect in Postgres. Leave provider-specific verification and event scope with the owning integration. Prove that a reconnect with a missed event or expired cursor restores authoritative current state, and polling reads the same state. The jobs and comments workflows own their event history and retention needs. [Internal API and events](spec.md#spec-20-internal-api-events-and-provider-contracts)
- **Q9.** Use generated HTTP routes from the shared contract on a disposable stack for local Schemathesis checks. Keep the schema internal and record the first reviewed OpenAPI baseline for subsequent oasdiff comparisons. [Phase 1 quality handoff](../phase-1-monorepo-and-quality-baseline/spec.md#phase-1--monorepo-and-quality-baseline)

### Round 2 decisions

- **Q1.** Publish the product display name and the Authorship Light/Dark palette for the public site and workspace. Publish artifact labels and availability for the workspace catalog, preserving the stable type keys. The next page load reflects the change without rebuilding either app. Keep the workspace bootstrap projection limited to the name and available artifact types, and deliver the palette separately. Billing and AI have no running app workflows in the Phase 3 checkout and join publication with their owning phases. [Configuration reference](spec.md#configuration-reference) · [Design spec](../../docs/design.md)
- **Q10.** Keep Postgres authoritative for publication and history. Phase 4 uses a durable local copy of validated public settings and proves recovery by restarting Fastify with Postgres stopped. Phase 5 verifies the hosted storage choice. [Hosting and deployment](../../docs/roadmap.md#phase-5-environments-ci-and-staging-skeleton)
- **Q11.** Check permission to view configuration history, publish settings and roll back settings separately. The local harness proves an actor with history access is denied both write actions. Phase 6 assigns these permissions to verified staff. [Runtime configuration and admin controls](spec.md#spec-18-runtime-configuration-and-admin-controls)
- **Q12.** Retain all published settings versions, configuration audit entries and publication replay receipts in Phase 4. Revisit retention when real jobs can reference versions. [Configuration rules](spec.md#rules)

### Round 3 decisions

- **Q13.** When Postgres commits a publication but the public copy cannot be updated, return a retryable public update pending result. Continue to serve the previous validated public copy. An authorized retry with the same key repairs public delivery without a second publication or audit entry. A retry for an older version leaves a newer public copy in place. Use explicit recovery without periodic database polling. [Public settings delivery ADR](../../docs/adr/0010-public-settings-without-postgres.md)
- **Q14.** Fresh local setup explicitly initializes the public copy from validated deployment settings. A missing or invalid copy on later startup returns a typed unavailable error for public settings. Liveness still reports process status. [Phase 4 specification](spec.md#phase-4-api-foundation-and-runtime-configuration)
- **Q15.** Keep the Astro site static. Apply the published display name and Authorship palette in the browser on page load. The initial static HTML retains build-time branding. [Phase 4 specification](spec.md#phase-4-api-foundation-and-runtime-configuration)
- **Q16.** Allow zero available artifact types and show a workspace empty state. Availability governs the catalog and future new creation. Existing artifacts and share links continue to use their access policies. [Phase 4 specification](spec.md#phase-4-api-foundation-and-runtime-configuration)

## D-009 — Everything is runtime configuration

- **Grade:** C — confirmed in grilling rounds 4 and 5
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§9, 20, 27
- **Status:** accepted

### Decision

Artifact types, import handlers, exporters, themes, layouts, generation prompts, models, roles, limits and product settings are configuration. Configuration is edited at runtime through an admin interface, is versioned, and is validated with Zod on read.

### Consequences

Code provides registries, validators and adapters and reads type IDs, labels, handlers, exporters and limits from configuration. Publishing runtime settings needs no application redeploy. Running jobs and retries of unfinished work use the published settings version recorded when the job started. [Configuration reference](spec.md#configuration-reference)

## D-022 — Internal API contract and HTTP boundary

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §13; techstack research set
- **Status:** accepted

### Decision

The main service uses Fastify with oRPC and Zod. One typed contract in `@acme/api-contract` produces client types and the internal OpenAPI document. Outbound HTTP goes through a `safeFetch` wrapper using `ky` with an eight-second timeout and retries on GET only. A separate SSRF-hardened fetcher handles user-supplied URLs. Webhook routes use a raw-body parser only on that route and verify signatures over the raw bytes.

### Consequences

No hand-written API client types, no direct `fetch` or `axios` in business code, and no outbound call without a timeout. REST endpoints are generated from the same contract rather than maintained separately.
