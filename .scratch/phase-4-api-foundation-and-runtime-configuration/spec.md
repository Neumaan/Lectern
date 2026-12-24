[Phase decisions](decisions.md) · [Roadmap](../../docs/roadmap.md)

# Phase 4 API foundation and runtime configuration

Status: complete (committed on stage; live Docker Postgres 18, Schemathesis 4.36.5, oasdiff v1.46.0, security:check, and full quality/E2E gates passed; no remote configured for PR promotion)

[Phase plan](../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) · [Approved decisions](decisions.md#33-phase-4-api-foundation-and-runtime-configuration) · [Public settings delivery ADR](../../docs/adr/0010-public-settings-without-postgres.md)

## Phase work

See the [Phase 4 specification](#phase-4-api-foundation-and-runtime-configuration) for the approved public settings scope, local permission and recovery boundaries, and acceptance evidence.

1. Wire request IDs, validation, typed errors, and context for internal identity, tenant, permissions and the active configuration version. Add the local context seams for later Clerk and staff checks.
2. Prove write idempotency and the signed-webhook boundary. Verify signatures against original request bytes and prove that event replay preserves the result.
3. Define provider adapter contracts as each phase needs them. Prove event reconnect and the applicable polling fallback through deterministic test cases. Protected production routes use actual authorization when the identity integration lands.
4. Implement versioned configuration, validation, audit, publishing and rollback behind the shared permission boundary. Prove version pinning in tests. Connect staff identity in Phase 6 and real job retries in Phase 11.

## Problem Statement

Operators need to update the public site and workspace without a rebuild, recover a failed delivery without repeating a write, and restore earlier settings without changing work already in progress. Public settings must remain available through a restart with Postgres stopped. Feature teams also need trusted request context, consistent errors, signed webhook replay, and reconnect behavior before adding accounts, billing, jobs, and comments.

## Solution

Extend the existing Fastify and shared contract interfaces with versioned settings and a protected local operator workflow. Use Postgres for authoritative writes and a durable, validated copy for public reads. Prove webhook, stream recovery, and generated HTTP behavior on the local stack. Carry the verified interfaces into the feature phases that own their deployed consumers.

## User Stories

1. As a developer, I want fresh local setup to initialize validated public settings, so that the local stack starts with known branding.
2. As a workspace user, I want bootstrap to recover after an API restart with Postgres stopped, so that I can still open the workspace.
3. As an operator, I want a typed failure when the public copy is missing or invalid, so that I can repair it without unintentionally restoring deployment settings.
4. As an operator, I want process liveness and public settings reads to leave Neon idle, so that routine traffic preserves the compute budget.
5. As an operator, I want to validate and review a complete candidate against the current version, so that I can see what will change before publishing.
6. As an operator, I want an invalid candidate or stale publish request to be rejected, so that it cannot replace valid newer settings.
7. As an operator, I want to publish a display name, so that the public site and workspace use it on the next page load without a rebuild.
8. As a maintainer, I want typed errors with request IDs and safe logs, so that I can correlate validation and authorization failures.
9. As a maintainer, I want the server to resolve identity, tenant, permissions, and the relevant settings version, so that protected commands can trust their context.
10. As a reviewer, I want history, publish, and rollback permissions to be checked separately, so that a read-only reviewer cannot change settings.
11. As an operator, I want identical concurrent or retried publication requests to return one committed result, so that they create one version and one audit entry.
12. As an operator, I want a reused key with changed input to return a conflict, so that a retry cannot silently become a different publication.
13. As a reviewer, I want authorization checked again before replay, so that a caller who lost access cannot recover an earlier result or repair delivery.
14. As an operator, I want to see when a publication has committed but public delivery is pending, so that I can retry safely while the previous copy remains visible.
15. As an operator, I want a same-key retry or explicit repair to finish delivery, so that a restart or lost response cannot create duplicate effects or overwrite a newer public copy.
16. As a site visitor, I want the published Authorship Light and Dark palettes, so that the site and workspace use the same settings without a rebuild.
17. As an operator, I want to update artifact labels and availability while preserving type keys, so that catalog edits preserve artifact identity.
18. As a workspace user, I want a clear empty state when all types are unavailable, so that I can distinguish an intentional empty catalog from a settings error.
19. As an operator, I want to roll back to validated retained values with an audit reason, so that I can restore settings and see the history of the change.
20. As a workflow maintainer, I want active and retried unfinished work to keep its original settings version, so that a publish or rollback cannot change its behavior midway.
21. As a workflow maintainer, I want new work to select the active version, so that a successful publish or rollback affects subsequent work.
22. As a provider integration maintainer, I want signed webhook fixtures verified over the original bytes before processing, so that invalid deliveries produce zero durable effects.
23. As a provider integration maintainer, I want a verified webhook replay to preserve the first result, so that a duplicate delivery produces one durable effect.
24. As a stream client, I want missed events and expired cursors to recover authoritative state and resume, so that a reconnect restores the expected view.
25. As a stream client, I want polling to read the same current state when streaming is unavailable, so that both transports converge.
26. As an API maintainer, I want generated HTTP tests and a reviewed OpenAPI baseline, so that the running contract can be checked and later changes compared.
27. As a release maintainer, I want evidence from one revision of the local stack, so that I can verify the Phase 4 gate and identify later-phase work.

## Implementation Decisions

### Request and authorization

- Extend the existing Fastify/oRPC/Zod boundary. Reuse correlated request IDs, typed public errors, safe structured logs and the generated contract. Resolve internal actor identity, tenant and permissions from trusted server context. Provide the active published settings version to operations that consume it. Public settings and process liveness work without a database query.
- Use an explicitly enabled local harness with a server-supplied actor to exercise protected configuration commands. Evaluate history, publish and rollback permissions separately through `@acme/authz`. Deny missing permissions, including on replay. Deploy operator HTTP access and `/admin/config` with verified staff identity in Phase 6.
- Use the existing Phase 3 tenant and replay contracts. Scope replay receipts to the operation and trusted caller context, including the tenant where applicable. Reusing the key for changed canonical input returns a conflict. Concurrent duplicates produce one business effect. Reconcile an unknown commit outcome before retrying a write.
- Keep the operator command interface responsible for the complete outcome of validation, authorization, version checks, replay, commit, and public delivery. Its caller provides trusted context, the candidate or rollback target, the reviewed active version, and the operation key. Keep transaction ordering and copy replacement inside the module. The public settings read interface exposes only the validated projection or a typed failure.

### Publish and roll back settings

- Support the product display name, stable artifact keys with editable labels and availability, and the Authorship Light/Dark palette. Validate complete candidates with `@acme/config`. Review the change against the current published settings version and require the operator to reload after a concurrent update. Keep draft editing within the editing session.
- Commit an immutable published settings version, the active version change, its audit record and replay receipt together in Postgres. Keep the settings schema version separate from the published settings version. Rollback publishes a new version from a retained version after validation against the current schema. Audit records identify the actor, previous version, resulting version and, for rollback, the source version and reason.
- Retain all versions, audit entries and publication replay receipts in Phase 4. Test that work started on a previous version, including a retry of unfinished work, can still read that version after publication and rollback. New work selects the current version. Phase 11 integrates this behavior with actual job retries and revisits retention.

### Deliver public settings

- Initialize the durable local public copy explicitly from validated deployment settings on fresh setup. Validate public settings on read. Missing or invalid public settings on a later startup produce a typed unavailable result independently of `/healthz`. Stop Postgres, restart Fastify and recover the last validated public copy without contacting Neon or Postgres.
- Update the durable public copy after the authoritative commit. Complete publication when the public copy contains that version or a newer one. If the update fails, preserve the previous validated copy and return a retryable public update pending result. Recheck authorization when the same key is retried, recover delivery without repeating the commit, and prevent an older retry from replacing a newer public copy. Use an explicit repair path and keep periodic polling off Postgres.
- Keep workspace bootstrap limited to the name and available artifact keys and labels. Deliver the palette separately. Both shells use the published name and palette on the next page load without a rebuild. Astro applies the values in the browser to its static pages. When no artifact type is available, show the workspace empty state. Saved artifacts and share links continue to follow their existing access policies.

### Webhooks, reconnect and API verification

- Verify webhook signatures over the original bytes on the dedicated test route before accepting a validated event. Use an approved signed fixture and prove a durable effect in real local Postgres. Invalid signatures and payloads leave no effect. A verified event replay leaves exactly one effect. The first provider workflow defines its event-ID scope and verifies its provider-specific contract.
- Prove missed-event and expired-cursor reconnect deterministically. Reconnect restores authoritative current state and resumes delivery. Polling reads that same state when streaming is unavailable. The jobs and comments workflows define their own event payloads and retention.
- Generate the internal OpenAPI artifact and HTTP routes from the shared contract. Run Schemathesis locally against the disposable stack and record the first reviewed OpenAPI baseline for later oasdiff comparisons. The first real event publisher owns its transactional outbox and dispatcher.

## Testing Decisions

Use the approved interfaces below. In each ticket, make one observable assertion fail first, implement enough to pass it, then repeat for the next behavior. Use explicit expected values, deterministic controls for time and cursors, the actual modules, and real local Postgres for durable effects. Inspect durable records alongside HTTP results where the requirement concerns atomicity or replay.

| Test seam | Coverage and prior art |
|---|---|
| Built browser and public Fastify HTTP | Phase 2 built-stack bootstrap, settings recovery, and Authorship theme tests establish the starting behavior. Extend them for reload, restart, and the empty catalog. Protected decisions are exercised separately. |
| Local authenticated Fastify command interface with real Postgres | Extend the existing Fastify error-contract tests and Phase 3 live Postgres acceptance approach. Verify permissions, optimistic version checks, audit, replay, partial delivery, rollback, and version pinning through commands and observable results. Clerk identity verification is outside this seam. |
| Actual HTTP for signed webhooks, SSE, and polling | Verify original bytes and durable webhook effects through Fastify. Use deterministic source state and cursor cases for stream recovery. Provider-specific behavior and actual job persistence are outside these proofs. |
| Generated HTTP on a disposable stack | Build on the Phase 2 OpenAPI artifact tests. Run Schemathesis against the generated routes and record the accepted baseline. Use the targeted cases above to prove authorization, concurrency, and stream behavior. |

### Phase gate

| Proof | Acceptance evidence |
|---|---|
| Built-stack HTTP and browser | Show the same published name and Light/Dark palette in both apps on a new page load without rebuilding. Verify the catalog label, hidden types and zero-type state. Assert malformed input returns the shared error with its request ID. |
| Local Postgres and authorization | Reject invalid settings, stale publication, absent staff permission and changed input under a reused key. Prove one version and one audit entry for concurrent duplicates, and deny replay after permission is lost. |
| Publication, interruption and rollback | Stop Postgres and restart Fastify to prove database-free bootstrap and liveness. Exercise missing or invalid public copies. Force a public copy update failure after commit, recover with the same key, and show that an older retry cannot overwrite a newer copy. Roll back to retained values and verify both new and previously pinned work resolve the expected versions. |
| Webhook and event recovery | Assert one durable effect for a valid replay and zero effects for invalid requests. Show reconnect and polling converge on the same current state. |
| Contract and quality | Record the local Schemathesis run, reviewed OpenAPI baseline and repository quality checks. Record the revision and environment with real-stack evidence. |

## Out of Scope

- Hosted public-copy storage and staging smoke belong to Phase 5. Verified Clerk/staff identity and the deployed operator interface belong to Phase 6. Saved drafts and approval queues are outside the Phase 4 workflow.
- Phase 7 owns the billing catalog and provider webhook. Phase 11 owns actual AI jobs, retry pinning in generation, and the retention review. Phase 13 owns guest comments. Each feature owns its payloads, event identity, adapters, and live checks. The first event publisher owns the transactional outbox and dispatcher.
- Static initial HTML keeps its build-time branding. Changes are applied in the browser on page load. Artifact creation, saved artifact access, and guest link permissions stay with their owning workflows.

## Further Notes

The repository spec plan assigns Phase 4 work from Specs 1, 18, 20, and 22. The [Phase 3 persistence contracts](../phase-3-database-and-storage/spec.md#persistence-replay-and-outbox-contracts) and [Neon compute budget](../phase-3-database-and-storage/decisions.md#neon-free-compute-budget) apply throughout. The following ticket map records the approved breakdown and direct blockers.

| Ticket | Spec-plan coverage | Stories | Blocked by |
|---|---|---|---|
| [01. Recover public settings after restart](issues/01-recover-public-settings-after-restart.md#01-recover-public-settings-after-restart) | 1, 18 | 1–4 | None |
| [02. Publish a display-name change exactly once](issues/02-publish-display-name-exactly-once.md#02-publish-a-display-name-change-exactly-once) | 1, 18, 20, 22 | 5–13 | 01 |
| [03. Recover a committed publication when delivery fails](issues/03-recover-publication-delivery.md#03-recover-a-committed-publication-when-delivery-fails) | 18, 20, 22 | 13–15 | 02 |
| [04. Publish and apply the Authorship palette](issues/04-publish-authorship-palette.md#04-publish-and-apply-the-authorship-palette) | 1, 18 | 16 | 02 |
| [05. Publish artifact labels and availability](issues/05-publish-artifact-catalog.md#05-publish-artifact-labels-and-availability) | 1, 18 | 17–18 | 02 |
| [06. Roll back settings and preserve pinned versions](issues/06-roll-back-and-preserve-pinned-versions.md#06-roll-back-settings-and-preserve-pinned-versions) | 18, 20, 22 | 10, 19–21 | 03 |
| [07. Accept a signed webhook once](issues/07-accept-signed-webhook-once.md#07-accept-a-signed-webhook-once) | 20, 22 | 22–23 | None |
| [08. Recover event state through reconnect and polling](issues/08-recover-event-state.md#08-recover-event-state-through-reconnect-and-polling) | 20 | 24–25 | None |
| [09. Exercise generated HTTP and establish the OpenAPI baseline](issues/09-verify-generated-http-contract.md#09-exercise-generated-http-and-establish-the-openapi-baseline) | 1, 20, 22 | 26 | 02 |
| [10. Record the Phase 4 gate](issues/10-record-phase-gate.md#10-record-the-phase-4-gate) | 1, 18, 20, 22 | 27 | 04–09 |

## Spec 18. Runtime configuration and admin controls

**Depends on.** Specs 1, 19.

**Covers.** Define typed validation and access for runtime settings, staff permissions, audit, publish and rollback. Cover branding, plans, limits, themes, prompts, models, handlers, and configuration versions for active jobs and retries. [Configuration reference](#rules)

**Related sources.** [Internal admin and support](../phase-8-public-website-and-onboarding/spec.md#internal-admin-and-support) · [Shared configuration decisions · Q63–Q68](../../docs/archive/research/early-grilling.md#20-shared-configuration-review) · [Pinned configuration version · Q23](../../docs/archive/research/early-grilling.md#index-round-3-decisions) · [Bootstrap and startup configuration](../phase-2-shared-packages/decisions.md#32-phase-2-shared-packages) · [D-001](../phase-0-scope-and-readiness/decisions.md#d-001--configurable-product-identity) · [D-009](decisions.md#d-009--everything-is-runtime-configuration) · [D-022](decisions.md#d-022--internal-api-contract-and-http-boundary) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [D-024](../phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) · [Runtime configuration rationale](../../docs/adr/0002-config-driven-runtime.md)

**Done when.** Invalid config blocks use. Publishing and rolling back affects new jobs. Active and retried unfinished work use their recorded configuration version.

**Open or to verify.** Refine field schemas with the owning specs, including limits, catalog defaults and staged publication controls.

## Spec 20. Internal API, events, and provider contracts

**Depends on.** Specs 1, 19.

**Covers.** Own the shared Fastify/oRPC/Zod contract, generated client and OpenAPI, error shapes, request context, SSE and replay, signed webhooks, idempotency and provider adapter contracts. [API contract](decisions.md#d-022--internal-api-contract-and-http-boundary) · [Error handling and recovery](#error-handling-and-recovery) · [Jobs and progress](../phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress)

**Related sources.** [API and job boundaries · Q4, Q8, Q19](../../docs/archive/research/early-grilling.md#13-techstack-round--settled) · [Typed errors, request context and HTTP](../phase-2-shared-packages/decisions.md#32-phase-2-shared-packages) · [D-012](../phase-13-exports-publishing-and-comments/decisions.md#d-012--comments-over-sse-with-polling-fallback)

**Done when.** Schema validation rejects malformed inputs, the client and API agree on the contract, duplicate events do not repeat side effects, and reconnect returns the correct current state.

**Open or to verify.** Specify request and event payloads with their feature owners. Verify provider fixtures against accepted contracts.

## Configuration reference

Runtime configuration is versioned, edited through the admin interface, and validated with Zod on every read. Publishing settings needs no application redeploy. The inventory below describes the configuration surface. Exact field schemas are refined with each contract.

### Phase 2 and Phase 4 configuration

Initial defaults live in:

- [`packages/config/defaults/product.json`](../../packages/config/defaults/product.json) — branding and artifact catalog.
- [`packages/config/defaults/authorship.json`](../../packages/config/defaults/authorship.json) — Authorship Light/Dark tokens and `defaultMode` (`system` | `light` | `dark`).
- [`packages/config/defaults/content.json`](../../packages/config/defaults/content.json) — navigation labels, public/workspace copy, recovery messages, and 404 text.
- [`packages/config/defaults/features.json`](../../packages/config/defaults/features.json) — runtime feature flags (`helpPage`, `publicSiteLink`, `artifactCatalog`, `themeSync`).
- [`packages/config/defaults/localization.json`](../../packages/config/defaults/localization.json) — BCP 47 locale, text direction (`ltr` | `rtl`), ISO 4217 currency, IANA time zone, and default artifact language (`packages/config/lib/locales.ts` provides `Intl` formatters, including integer minor-unit currency formatting).
- [`packages/config/defaults/limits.json`](../../packages/config/defaults/limits.json) — validated operational bounds and defaults for DB pool, HTTP retry/deadlines, and storage TTLs (`packages/db/lib/settings.ts` consumes DB defaults and bounds directly; `packages/http` and `packages/storage` can consume `@acme/config` directly once that internal workspace dependency is approved).

Shared route paths, route metadata, and URL builders live in [`packages/config/lib/routes.ts`](../../packages/config/lib/routes.ts).

Authoritative runtime publication and rollback live in Postgres (`packages/db/migrations/0002_runtime_settings.sql` and `@acme/db`):

- `app.config_versions`: immutable published versions (schema version, validated payload, actor ID, optional source version and reason).
- `app.config_state`: active version pointer per tenant.
- `app.config_audit`: append-only audit log for `publish` and `rollback`.
- `app.config_receipts`: idempotent replay receipts keyed by `(tenant_id, operation, idempotency_key)` with canonical request hash and delivery status (`pending` | `delivered`).

Permissions are evaluated separately through `@acme/authz` (`config:history`, `config:publish`, `config:rollback`). Delivery repair checks `config:publish` or `config:rollback` again before retrying.

Public reads (`GET /public/branding`, `GET /public/content`, `GET /public/features`, `GET /public/localization`, `GET /rpc/workspace/bootstrap`, `GET /rpc/workspace/theme`, `GET /rpc/workspace/content`, `GET /rpc/workspace/features`, `GET /rpc/workspace/localization`) read from the durable validated envelope copy (`PUBLIC_SETTINGS_COPY_FILE`) without querying Postgres. Missing or invalid copies return HTTP `503 SERVICE_UNAVAILABLE` with a `requestId` without silently restoring defaults, while `/healthz` stays `200`. Updates never move the public copy back to a lower version. Setting `features.artifactCatalog` to `false` hides the workspace catalog and makes `/rpc/workspace/bootstrap` return `artifactTypes: []`; setting `features.themeSync` to `false` makes theme projections return `{}` so the API and both apps agree.

Add `theme.defaultMode`, `theme.light`, or `theme.dark` to override Authorship mode or colors, `features` to toggle runtime feature availability, `localization` to change locale/direction/currency/time zone, or `navigation` and `copy` to override labels, recovery copy, and UI text. Set an artifact type’s `available` field to `false` to hide it while retaining its key; setting all types to `false` produces an intentional empty catalog state in the workspace. Set `PUBLIC_SITE_ORIGIN` on the API and `PUBLIC_API_ORIGIN` when building the static site so the browser applies published values on page load without a rebuild.

The local operator HTTP routes (`/internal/config/history`, `/internal/config/review`, `/internal/config/publish`, `/internal/config/rollback`, `/internal/config/repair-delivery`) are registered only when the explicit `operatorHarness` is enabled. Production deployment mounts operator HTTP access with verified staff identity in Phase 6.

- `@acme/config` owns shared schemas, validation and the explicit projection of public settings. Each app supplies its own environment inputs. Start with the existing port and URL settings and the API address needed by the workspace. Generated local URLs use IPv4 `127.0.0.1`. Deployment addresses come from their environment settings.
- Production is the default operating profile. Local development explicitly selects local settings and runs the real applications and services for the workflows implemented in that phase. Accounts use the actual Clerk integration with development credentials locally once Phase 6 delivers signup. Validate required settings in both environments and report failures with the setting name and a safe reason.
- Astro and Fastify validate deployment-supplied product settings through shared schemas. The workspace bootstrap returns only the app display name and the keys and labels of available artifact types. Pricing and subscription plans load separately when billing ships. Public branding, bootstrap, and `/healthz` run with Postgres absent.
- Phase 4 owns runtime publication and rollback. The subscription catalog joins runtime configuration with billing in Phase 7. It covers plan names, prices, currencies, intervals and allowances. Billing owns checkout and entitlements, and credentials come from Infisical. [Phase 2 plan](../../docs/roadmap.md#phase-2-shared-packages) · [Runtime publication](../../docs/roadmap.md#phase-4-api-foundation-and-runtime-configuration) · [Billing phase](../../docs/roadmap.md#phase-7-billing-credit-wallet-and-transactional-email)

- The shared UI stylesheet consumes the validated Authorship defaults for Light and Dark. Keep the public workspace bootstrap projection limited to the app name and available Artifact types. Runtime palette publication follows Phase 4. Account preference persistence follows the accounts workflow. [Design spec](../../docs/design.md)

### Top-level shape

| Key | Type | Purpose |
|---|---|---|
| `config.version` | integer | Schema version and migration target, distinct from the version of published settings used by a job |
| `product` | object | Product-wide settings such as the display name |
| `localization` | object | Interface language, supported artifact languages and regional formatting preferences |
| `artifacts.types` | array | Artifact type definitions and release availability |
| `imports` | array | Input channel, accepted formats and MIME types, size cap and unit, handler, and supported target artifact types |
| `exporters` | array | Output format and MIME type, enabled artifact types, runner and option schema |
| `themes` | array | Theme catalog |
| `layouts` | array | Layout catalog |
| `generation.prompts` | array | Prompt role, version and reference |
| `models` | array | Provider, model, role and limits |
| `runtime.limits` | object | File size, source count, text and conversion concurrency caps. V1 sets 500 pages per paginated source and 50 slides per deck. |
| `collaboration.comments` | object | Transport and poll interval |
| `share.roles` | array | Reusable role definitions. Password, expiry, guest downloads and analytics are settings on each artifact's share grant. |
| `auth` | object | Authentication adapter selection. V1 uses Clerk. |
| `storage` | object | Object storage adapter selection and lifecycle settings, including the 24-hour lifetime for temporary processing copies |
| `converter` | object | Endpoint and timeout for the existing Go converter, plus its rare Typst fallback |
| `runtime.host` | object | Hosting profile and concurrency limits. Render allocation and Node version are deployment settings. |
| `rateLimits` | array | Sliding windows per plan, user and public route in Upstash |
| `jobs` | object | Job runner limits, retry policy and progress-state TTL |
| `billing` | object | Dodo product IDs, plan labels and allowances, monthly and annual prices and intervals, eligible buyer countries, default and country-specific billing currencies, credit grant amounts and cadence, credit packs and expiry, and AI action prices |
| `ai` | object | Mastra workflow settings and model provider adapters |
| `media` | object | Stock-photo and generated-image adapters, source and licence capture |
| `stage` | object | Slide canvas dimensions and aspect-ratio variants |
| `observability` | object | Error, analytics, email and optional LLM-trace adapters |

### Rules

- Every read validates configuration. Invalid configuration blocks use rather than falling back to a default.
- Record the published configuration version when a generation job starts. Retries of unfinished work use the same recorded version. Publishing or rolling back settings applies to new jobs.
- Customer-facing navigation, creation controls and APIs expose only launched artifact types and capabilities. Paid plan entitlements control access to launched capabilities. Customer-cohort rollout controls are deferred.
- Type ids, labels, handlers, exporters and limits are never literals in business code.
- Set runtime limits within the Render service's allocation. Changes to the main process allocation follow the [hosting decision](../phase-5-environments-ci-and-staging/decisions.md#d-021--main-process-hosting).
- A user can choose the language of an individual artifact. The launch interface is English. Regional formatting preferences apply independently of both language settings.
- Admins can select among integrated providers for search, images and models without a redeploy. Credentials are managed through Infisical. A storage provider change that moves existing data requires a migration.
- Share roles define reusable permission rules. A grant applies to an individual artifact through its share link, and view analytics are recorded against that artifact's ID.
- Review new configuration keys against their individual decision records. Open settings from the archived configuration backlog are tracked in the decision log, §20.

Decision: [D-009](decisions.md#d-009--everything-is-runtime-configuration).

## Error handling and recovery

Phase 2 implements the shared rules below and proves them through the workspace settings request. [Spec 20](#spec-20-internal-api-events-and-provider-contracts) owns the API contract, [Spec 15](../phase-2-shared-packages/spec.md#spec-15-design-system-and-accessibility) owns how errors appear in the interface, and [Spec 10](../phase-11-slide-format-and-ai-workflow/spec.md#spec-10-ai-workflow-and-job-recovery) owns durable job recovery. Feature specs define their own error cases, English copy, and recovery actions as they add workflows.

### Public errors

- Build public errors from an explicit allowlist. An API response contains a stable code, a safe English message, and the Fastify request ID. Validation errors may include approved public field paths and actionable English guidance. Use stable codes for client behavior.
- Describe what the user can do next. For an invalid field, explain how to correct it. For a temporary workspace failure, show “We couldn’t load your workspace settings. Try again.” Offer a manual **Retry** and show the request ID as a reference when the API supplied one. Use approved fallback copy for network failures, unrecognized responses, and unexpected server failures.
- Keep stack traces, raw exception messages, configuration values, provider responses, and database details out of public responses and UI. Apply the same rule to errors raised before a procedure runs. The browser selects approved copy and treats error text from unrecognized responses as untrusted.
- Keep diagnostics server-side. Log the stable code, request ID, and approved diagnostic fields through `@acme/logger`. Exclude credentials, customer data, and raw inputs. Missing or invalid required configuration stops startup and reports the failing field and constraint to the operator.

### Retry policy

- `@acme/http` may automatically retry eligible outbound GET requests up to four times after the initial attempt. Retry only transient failures, such as a connection interruption, rate limiting, or a temporary upstream outage. Stop on cancellation, a permanent failure, or expiry of the request deadline.
- Keep all attempts and delays within the existing eight-second outbound budget. Use backoff with jitter. When the upstream provides a valid `Retry-After`, wait at least that long or stop if it does not fit the remaining budget. Return the mapped failure when retries end.
- The workspace offers manual retry for a temporary failure loading its settings. Keep automatic retries at one layer per operation so attempts do not multiply. Writes, payments, and generation jobs follow their workflow’s idempotency, reconciliation, and recovery rules.

### Phase 2 acceptance

- Exercise the real Fastify/oRPC stack with malformed input and an unexpected failure. Assert the exact public fields and safe English copy. Confirm that sensitive input and exception text stay out of responses and logs, and that the public request ID matches the structured log.
- Exercise the workspace recovery state and verify that **Retry** can load settings after a transient failure with Postgres absent. Cover the approved fallback when the API gives no usable response.
- Exercise outbound HTTP against a local server. Verify recovery after a transient failure, at most five total attempts, no replay on permanent failures or writes, and cancellation and deadline enforcement. Control the clock and jitter in policy tests so timings are deterministic.
