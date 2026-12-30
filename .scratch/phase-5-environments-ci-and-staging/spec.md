# Phase 5 specification

Status: ready-for-agent

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

Follow the [approved staging decisions](decisions.md#34-phase-5-environments-ci-and-staging-skeleton) for access, deployment, CI and rollback. The scaffold spans Phases 1–5. [Phase 5 gate](../../docs/roadmap.md#phase-5-environments-ci-and-staging-skeleton) · [Route ownership](../phase-8-public-website-and-onboarding/spec.md#signed-in-workspace) · [Smoke checks](../../docs/testing.md#test-environments-and-provider-boundaries)

## Problem Statement

Phases 1–4 prove the scaffold locally. The workspace still opens anonymously, readiness can reach the database without an operator check, and public settings survive a local restart through local storage. A passing source check cannot establish whether a hosted guest sees workspace HTML, an old session survives removal, or a release wakes Neon every five minutes. The owner needs a reproducible way to answer those questions before accepting a release.

## Solution

A developer can run the built stack offline. An approved tester can sign in to a dedicated staging environment, refresh the workspace and load its typed public settings. A visitor can read marketing pages and receive the unavailable guest state without learning which private routes exist. An operator can deploy one checked revision, prove isolation and recover the previous release without undoing a newer published settings version.

## User Stories

1. As a developer, I want a frozen install and documented startup sequence, so that a clean checkout reproduces the tested build.
2. As a developer, I want invalid environment combinations rejected early, so that local work cannot use hosted tenant data by mistake.
3. As a developer, I want offline sign-in checks, so that routine changes need no Clerk credentials.
4. As a reviewer, I want the same source and build checks on PRs, so that a change cannot silently break a deployable surface.
5. As a reviewer, I want database-sensitive changes exercised on Postgres 18, so that engine differences surface before release.
6. As a reviewer, I want schema compatibility and generated requests checked, so that private API changes are deliberate.
7. As a visitor, I want public pages to load without signing in, so that I can evaluate Lectern.
8. As a guest, I want an unavailable link to show a safe state, so that I receive no private artifact data.
9. As a signed-out visitor, I want one sign-in destination, so that private paths never appear in sign-in links.
10. As an approved tester, I want email-code sign-in, so that I can test without Google.
11. As an approved tester, I want Google sign-in, so that I can test the second supported method.
12. As a tester, I want accessible failure and retry states, so that a cancelled or expired challenge does not strand me.
13. As a tester, I want a valid session to survive a refresh, so that I can continue using the workspace.
14. As a tenant, I want my records and private objects isolated, so that another tester cannot discover them.
15. As an operator, I want removing a tester to end existing access, so that old sessions cannot bypass removal.
16. As an operator, I want separate liveness and readiness results, so that monitoring leaves Neon asleep.
17. As an operator, I want settings available across a restart, so that public reads survive database suspension.
18. As an operator, I want serialized migrations and conditional settings writes, so that overlapping releases cannot regress state.
19. As an operator, I want recoverable provider access, so that losing the primary MFA device does not prevent rollback.
20. As a release owner, I want the deployed revision on each service, so that mixed versions cannot pass smoke checks.
21. As a release owner, I want a failed candidate reverted only when safe, so that a provider outage cannot cause a second incident.
22. As a release owner, I want correlated, sanitized diagnostics, so that failures can be traced without exposing credentials.
23. As the project owner, I want usage evidence before a paid upgrade, so that I control new charges.
24. As a release owner, I want one evidence record per candidate, so that another operator can reproduce the decision.

## Implementation Decisions

### Environment and operator access

Keep deployment environment distinct from the existing local and production runtime profiles. Validate each app's configuration with Zod before binding a listener or accepting traffic. Fail closed on missing required values, unexpected origin schemes, mixed resource identities, hosted test authentication or an enabled hosted operator harness. Name invalid fields without their values. Keep the workspace's browser configuration limited to public inputs.

| Environment | Runtime and data | Identity and secrets |
|---|---|---|
| Local | Local profile, local Postgres and local durable settings | Approved offline Clerk fake or separate development instance for manual use |
| CI | Production-like builds, isolated Workers bindings, PGlite and disposable Postgres 18 | Offline third-party boundaries only, no hosted credentials |
| Staging | Production profile, Virginia Render and isolated Virginia Neon, two private R2 buckets | Dedicated Clerk development instance and scoped staging secrets |
| Production | Validate schema and separation with synthetic inputs only | Empty secret environment, no provisioning or live access |

Version the Render and Wrangler definitions. Sync only required secrets from Infisical into each runtime. Startup must work while Infisical is unavailable after a successful sync. Keep the inventory in a password manager and backup codes offline. Rehearse clean-browser recovery for GitHub, Cloudflare, Render, Neon and Infisical with backup MFA and an independent email. Record only date and outcome. Verify Upstash account access. The owner approves additional costs before they are incurred.

### Browser and API behavior

Apply the following labels to the owner's confirmed base domain. Require HTTPS, explicit browser origins, host-scoped cookies and no credentialed wildcard. Keep guest and workspace state separate. All staging responses carry `X-Robots-Tag: noindex, nofollow`. Exclude staging URLs from sitemaps.

| Host label | Behavior | Cache |
|---|---|---|
| staging | Astro static marketing and help, no sign-in | Revalidate HTML on deployment |
| share-staging | Astro renders the guest artifact and content ID route on request, showing unavailable | No-store |
| app-staging | Vite workspace and custom sign-in on Workers, including refreshes | No-store for HTML, redirects and errors |
| api-staging | Render Fastify serves the typed contract and probes | No-store by default |

Cache fingerprinted public assets immutably for one year. Keep host and path distinct in cache keys. Check alternating requests to the same path across hosts and users. A generic SPA fallback must never serve private HTML before the access check.

| Request | Observable result |
|---|---|
| Signed-out private browser navigation, known or unknown | Redirect to exactly `/sign-in` before route resolution. Never echo the destination in parameters, metadata, response or referrer to the identity provider. |
| Public sign-in and required callbacks | Remain reachable without a session. Ignore caller-supplied return destinations. Successful verification always opens `/app`. |
| Approved session | Direct load and refresh work. A missing or inaccessible private page has the same generic 404. |
| Private API | Missing, invalid or revoked session receives generic 401. Authenticated missing and forbidden resources have matching 404 details. Never redirect an API client to HTML. |
| Public bootstrap | Return only the existing public projection without authentication or a database connection. |
| Hosted operator configuration | No deployed local operator routes. Readiness has its own policy below. |

Use Lectern controls and Authorship styling for email entry, code verification and Google. Handle pending, invalid or expired code, retry, cancellation and provider failure with keyboard focus and accessible feedback. Suppress repeated submissions. Clerk owns verification and session lifecycle through `@acme/auth`. Keep provider identifiers inside the adapter and use shared authorization for access decisions. Only approved testers may register through either method. Removing approval must revoke active sessions and deny subsequent navigation, private requests and re-registration until reapproved. Verification failure never grants access. No customer or tenant provisioning is implied by successful sign-in.

### Data and process behavior

- Preserve Postgres as the authority for published settings versions. A separate explicit initialization command creates the validated public projection in the private settings bucket only when absent. Routine deploys never seed it. Use conditional writes, re-read after contention and reject older versions. Replay of the same version and payload is harmless. A conflicting payload cannot replace it.
- Maintain the last valid projection during a transient read failure. On a cold start without a valid copy, keep liveness available and return the existing typed unavailable response for bootstrap. No fallback to Postgres or hardcoded branding. Preserve pending delivery and authorized repair without republishing. See [ADR 0010](../../docs/adr/0010-public-settings-without-postgres.md).
- Use separate credentials for the private tenant-object bucket. Exercise the shared storage contract with synthetic tenant keys, signed access, expiry, replacement and cleanup. Denied requests issue no access grant. Verify that settings credentials cannot read tenant objects.
- Use the pooled application role where appropriate and the direct migration role only for serialized additive migrations. Verify tenant context, row security and pooled connection reuse on the real engine. No new customer schema is planned.
- Run one Node.js 26 Fastify service within 512 MB. Stop accepting work on shutdown, drain accepted requests and close the pool. The converter operates separately.
- A Cloudflare scheduled Worker sends a bounded request only to `/healthz` every five minutes around the clock. Process liveness returns 200 without consulting storage, auth or Postgres. Missing or incorrect operator credentials on `/readyz` return 404 before any database work. Valid credentials allow a bounded database diagnostic with a sanitized success or unavailable response. Never schedule readiness.

### Checks and promotion

| Trigger | Required behavior |
|---|---|
| Local and PR | Frozen install, formatting, lint, dependency and quality rules, Knip, duplication, typecheck, build, Vitest, ast-grep, compatible PGlite cases, browser smoke, Workers binding tests and OpenAPI breaking-change check |
| API changes | Run Schemathesis against the disposable live API and compare the generated contract to the reviewed baseline |
| Compatibility-sensitive changes | Run Postgres 18 for migrations, database code, tenant isolation, persistence, database dependencies, configuration or related test infrastructure |
| Nightly at 02:00 Asia/Kolkata | Run both conditional suites, full browser regression, Lighthouse and accessibility. Skip only a previously successful nightly for that revision. Retry failed or incomplete revisions. |
| Manual | Permit reruns regardless of prior success. Live staging checks require a separate operator-triggered release. |
| Promotion | Attach local full Stryker and diff coverage for the exact revision and base. Keep hooks and passing Actions mandatory for a same-repository `stage` to `main` PR. |

Keep `stage` as default. Retain the documented GitHub Free ruleset exception. The initial promotion already happened. Preserve the normal PR size limit. Ordinary CI never uses Neon, live R2 or development credentials. Human review is required for protected workflow and infrastructure changes. New dependencies require owner approval under the repository rules.

### Release and recovery

1. The operator selects a passing immutable `stage` SHA. Verify required results and record the last verified compatible release for every service. Reject ambiguous revisions and overlapping migrations.
2. Apply migrations once under the migration role and record versions. Halt before deploying on failure. Initialize the settings copy separately only on fresh setup.
3. Deploy the same build revision to both Cloudflare surfaces and Render. Compare observed release identities, DNS, certificates, route ownership, caches, probes and browser bootstrap. A successful build alone cannot qualify a release.
4. If smoke identifies a candidate regression and a verified compatible predecessor exists, automatically restore all application surfaces to that release and repeat smoke. Keep additive migrations and the current published settings version. With no safe predecessor, unclear cause, provider outage or failed rollback, halt promotion and preserve sanitized evidence for review.
5. Rehearse with two identifiable compatible releases, verify the restored revision, then redeploy and recheck the intended candidate. Correlate request IDs, service revision and sanitized Sentry events. Keep telemetry bounded and nonblocking.

## Testing Decisions

Use the existing built-stack Playwright workflow as the primary acceptance test. Exercise real app packages through browser navigation and HTTP. Extend the current Fastify bootstrap, runtime publication, storage contract and pooled tenant tests for failure cases the browser cannot establish. Use a real Workers runtime with isolated bindings. Fake only third-party boundaries through approved fixtures. Inject clocks and IDs for expiry, schedule and retry tests. Each implementation change starts with a failing behavior test.

| Proof | Required observation |
|---|---|
| Clean setup | A fresh checkout starts locally. Built browser bootstrap works with Postgres stopped. Existing anonymous workspace tests now distinguish public bootstrap from authenticated navigation. |
| Access | Compare initial HTML, redirect location, metadata, cookies and API bodies across known and unknown destinations. Complete email and Google with real staging testers. Revoke an active tester and repeat access with the old session. |
| Persistence | On Postgres 18 and isolated staging, prove denied cross-tenant reads and writes, no context carryover after commit or rollback and distinct role privileges. Verify actual R2 readback, denied access, deletion and no leftover synthetic objects. |
| Settings | Race newer and older deliveries, restart Fastify without database access, invalidate a disposable copy and verify cold failure versus warm recovery. Restore a valid copy and prove repair preserves publication history. |
| Idle compute | After Neon suspends, capture at least 30 minutes of five-minute liveness results and provider compute metrics. Isolate the window from other database work. Separately prove authorized readiness wakes Neon. |
| Operations | Exercise in-flight shutdown, sanitized Sentry delivery, rollback, redeployment, a bounded k6 rehearsal and passive ZAP checks against isolated staging only. Record scope, limits, observations and cleanup. Phase 15 sets launch thresholds. |

### Completion evidence

Record candidate SHA, environment, check results, deployment IDs, migration versions, browser and API outcomes, provider observations, predecessor and restored revisions, redeploy result, cleanup and unresolved failures. Keep credentials, provider account details, raw session traces and customer data out of the record. Recovery evidence is limited to date and result. Link local mutation and coverage evidence to the promotion PR. Missing live evidence, a mixed revision, a failed recovery or an unresolved gate failure leaves Phase 5 incomplete.

## Out of Scope

Phase 6 owns customer signup, recovery, tenant provisioning, profiles, verified staff identity, deployed admin access and live Upstash rate limiting. Billing, paid access, saved artifacts, publication, exports and the complete paid rehearsal remain in later phases. Production provisioning, production region, incident routing and launch capacity thresholds belong to Phase 15.

## Further Notes

The owner has confirmed hostname labels. The base domain, development access and provider capabilities still need live confirmation. No paid change is authorized. The numbered specifications below preserve the shared scope of Phases 1–5. The [phase decisions](decisions.md) govern the staging release.


## Implementation tickets

Start with 01, 02 and 10. A ticket becomes actionable when all listed blockers are complete. The readiness label describes the scope. It does not grant provider access, dependency approval or permission to edit protected files.

- [01 Start the stack with isolated settings](issues/01-isolate-environments.md)
- [02 Rehearse provider recovery](issues/02-operator-recovery.md)
- [03 Protect readiness and drain the API](issues/03-protect-readiness.md)
- [04 Serve public and guest routes independently](issues/04-public-and-guest.md)
- [05 Guard workspace navigation and private requests](issues/05-workspace-access.md)
- [06 Sign in approved testers with email codes](issues/06-email-sign-in.md)
- [07 Sign in with Google and revoke tester access](issues/07-google-and-removal.md)
- [08 Recover public settings across restarts](issues/08-settings-delivery.md)
- [09 Keep tenant objects private in R2](issues/09-private-objects.md)
- [10 Verify a pull request without hosted secrets](issues/10-pr-checks.md)
- [11 Select compatibility and nightly tests](issues/11-scheduled-coverage.md)
- [12 Prepare isolated staging services](issues/12-staging-providers.md)
- [13 Migrate Neon and initialize staging settings](issues/13-migrate-staging.md)
- [14 Deploy a checked revision across staging](issues/14-manual-release.md)
- [15 Verify live sessions and data isolation](issues/15-live-proof.md)
- [16 Prove idle Neon and observable failures](issues/16-idle-and-monitoring.md)
- [17 Restore a compatible release and redeploy](issues/17-rollback.md)
- [18 Verify and record Phase 5 acceptance](issues/18-phase-gate.md)
- [19 Deliver public settings through R2](issues/19-settings-in-r2.md)
- [20 Refuse unsupported methods on workspace RPC routes](issues/20-rpc-methods.md)
- [21 Apply published copy to the guest page, Worker 404 and site titles](issues/21-site-runtime-copy.md)
- [24 Let pages ignore published settings they do not know](issues/24-ignore-unknown-published-settings.md)

## Phase work

1. Separate local, CI, staging and production configuration. Obtain approved Cloudflare, Render and isolated Neon staging access before deploying. Prepare the private provider-account inventory, a recovery email outside the Slides domain and MFA backup methods. Rehearse operator recovery before staging reliance.
2. Deploy the Astro and Vite web surfaces to Cloudflare and Fastify to Render. Apply migrations to isolated Neon staging. Verify HTTPS, route ownership and baseline cache separation between guest and workspace surfaces.
3. Keep the routine Render liveness probe process-only. Run database diagnostics on demand. Rehearse deployment and rollback of the scaffold.
4. Add build and real-stack smoke checks for staging. Run compatible checks with PGlite and use the matching Postgres container nightly and on compatibility-sensitive pull requests. Keep routine checks off hosted Neon. Carry local full Stryker evidence into the release verification.
5. Use Lectern's custom sign-in interface with Clerk through `@acme/auth` in a dedicated staging development instance. Verify email codes and Google sign-in for approved testers. Check that unauthorized requests reveal no internal destination, private APIs enforce sessions, and removing a tester revokes access and prevents re-registration.

## Spec 1. Application scaffold and shared foundations

**Depends on.** None.

**Covers.** Create the pnpm/Turborepo workspace, lockfile and task graph. Add buildless shared packages, typed environment and runtime settings, error and logging boundaries, app entry points, the typed API, tenant-aware persistence and storage, quality checks, and the staging smoke test. [Scaffold spec](#application-scaffold-and-shared-foundations) · [Adopted stack](../../docs/tech-stack.md#a-adopted)

**Related sources.** [Signed-in workspace](../phase-8-public-website-and-onboarding/spec.md#signed-in-workspace) · [Scaffold approvals](../phase-1-monorepo-and-quality-baseline/decisions.md#30-phase-1-monorepo-and-quality-baseline) · [Shared package approvals](../phase-2-shared-packages/decisions.md#32-phase-2-shared-packages) · [D-015](../phase-1-monorepo-and-quality-baseline/decisions.md#d-015--toolchain-and-hosting) · [D-018](../phase-1-monorepo-and-quality-baseline/decisions.md#d-018--runtime-languages) · [D-019](../phase-1-monorepo-and-quality-baseline/decisions.md#d-019--monorepo-and-package-manager) · [D-020](../phase-2-shared-packages/decisions.md#d-020--frontend-frameworks) · [D-022](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [D-027](../phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries) · [Stack architecture](../../docs/adr/0009-technology-stack.md)

**Done when.** A clean checkout can build and start the public and guest entry points, the workspace shell and Fastify. A typed browser-to-API request succeeds, the Postgres checks prove isolation, and the same revision passes the Cloudflare and Render smoke test.

**Open or to verify.** Record the selected compatible tool versions and the development resources available for staging. Customer sign-in and saved-chat workflows are owned by specs 4 and 7.

## Spec 17. Test harness and CI

**Depends on.** Specs 1, 16.

**Covers.** Own unit and browser harnesses, deterministic fixtures, PGlite-compatible checks, matching Postgres containers, approved provider fakes, lint, typecheck and quality reports. Run full repo-wide Stryker locally and attach the results to the pull request. [Verification rules](../../docs/testing.md) · [Quality gates](../phase-1-monorepo-and-quality-baseline/decisions.md#d-032--quality-gates-guardrails-and-strictness)

**Related sources.** [Database, providers and test evidence · Q28–Q33](../../docs/archive/research/early-grilling.md#index-round-4-decisions) · [Current test placement and thresholds](../phase-1-monorepo-and-quality-baseline/decisions.md#30-phase-1-monorepo-and-quality-baseline) · [D-013](../phase-0-scope-and-readiness/decisions.md#d-013--evidence-grades-and-assumptions-are-separated) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [Architecture record policy](../../docs/adr/0001-record-architecture-decisions.md) · [Evidence grading rationale](../../docs/adr/0008-evidence-and-grading.md)

**Done when.** The pull request passes fast CI checks and provides local real-stack smoke, mutation and coverage evidence. Test changes break on the regression with no app-internal mocks, skipped tests or threshold reductions.

**Open or to verify.** Attach coverage and mutation evidence for the closing pull request's revision and base. Verify the hosted checks on the configured remote. Preserve the matching Postgres checks for compatibility-sensitive changes and collect provider evidence in the owning phase.

## Spec 21. Environments, deployment, and routing

**Depends on.** Specs 1, 16.

**Covers.** Define local, CI, staging and production environments, Cloudflare and Render deployments, DNS, TLS, route ownership, secret separation, caches and rollback. Keep the routine Render probe independent of Neon. [Hosting](decisions.md#d-021--main-process-hosting) · [Frontend hosting](../phase-2-shared-packages/decisions.md#d-020--frontend-frameworks)

**Related sources.** [Deployment split](../phase-0-scope-and-readiness/decisions.md#28-phase-0-scope-and-billing-sign-off) · [Operator recovery · Q6](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [Isolated Neon and provider checks · Q28–Q30](../../docs/archive/research/early-grilling.md#index-round-4-decisions) · [Process-only liveness · Q47](../../docs/archive/research/early-grilling.md#17-paid-slides-launch-inputs-and-catalog-review) · [D-011](decisions.md#d-011--main-app-and-converter-are-separate-processes) · [D-015](../phase-1-monorepo-and-quality-baseline/decisions.md#d-015--toolchain-and-hosting) · [D-018](../phase-1-monorepo-and-quality-baseline/decisions.md#d-018--runtime-languages) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [Main process boundary rationale](../../docs/adr/0004-main-process-memory-boundary.md)

**Done when.** A release deploys and rolls back on isolated staging. Workspace and guest responses follow their cache policies, and liveness leaves Neon idle.

**Open or to verify.** Verify deployment access, environment separation, DNS, the hosting plan and the approved five-minute staging probe. Confirm the production profile and probe cadence before public launch.

## Application scaffold and shared foundations

V1 specification 1 · Shared scaffold scope

### Problem Statement

The Slides team needs a working application base before it can build customer features. Developers need to start the stack from a clean checkout, know where each route and service belongs, and reuse the same configuration, API, storage and access boundaries. Release owners need a repeatable way to verify that the base runs locally, in CI and on the staging hosts.

### Solution

Build the pnpm workspace, public and guest web entry points, workspace shell, Fastify API and shared packages. Wire the platform services needed by those entry points and document how to install, configure, migrate, start, test and deploy the base. Prove it with a live browser-to-API request, isolated persistence checks and a staging smoke test. The scaffold comes first in the build order. The full paid Slides workflow in staging remains the first product milestone.

### User Stories

1. As a developer, I want a clean checkout to install from one locked dependency graph, so that I can reproduce the CI build.
2. As a developer, I want one documented local development sequence, so that I can start the web apps, API and database and reset test data.
3. As a frontend developer, I want public, guest and workspace entry points with clear route ownership, so that I can add screens without overlapping routes.
4. As a frontend developer, I want a shared shell with navigation and failure states, so that new routes have a consistent starting point.
5. As a frontend developer, I want a typed API client, so that request and response changes are caught before deployment.
6. As a developer, I want public package entries and enforced dependency boundaries, so that apps can reuse shared code.
7. As a developer, I want validated environment and runtime settings, so that I can identify bad configuration early.
8. As a developer, I want logs and typed errors tied to a request ID, so that I can trace failures without exposing sensitive values.
9. As a developer, I want shared identity and permissions infrastructure, so that feature routes can enforce access through one request boundary.
10. As a developer, I want a repeatable database migration and typed tenant context, so that new features can safely persist data.
11. As a developer, I want shared storage and rate-limit adapters, so that later features inherit consistent timeouts and errors.
12. As a tester, I want deterministic fixtures and a reproducible local real-stack smoke test, so that a teammate can reproduce a failure from the same revision.
13. As a tester, I want to prove row-level security under the application role, so that a tenant cannot read or change another tenant's records through an incorrect query.
14. As an operator, I want process liveness separated from database readiness, so that routine probes leave Neon idle.
15. As an operator, I want the API to drain in-flight requests before closing its connections, so that a shutdown can finish accepted work.
16. As a release owner, I want a staging smoke test tied to the deployed revision, so that I can verify the application base before extending it.

### Implementation Decisions

- **Workspace and tooling.** Use one pnpm lockfile and Turborepo task graph on the adopted Node.js and TypeScript toolchain. Provide root workflows for frozen install, local startup, build, check, test, migration and reset. Enforce the app-to-package import rules. Shared packages export TypeScript through public entry points. Document the prerequisites, ports, startup order and commands a developer needs after a clean checkout.
- **Web entry points and UI.** Use Astro and Starlight for the public site and help, Astro at the edge for guest route dispatch, and Vite, React and TanStack Router for the workspace shell. Set up shared UI primitives and tokens, keyboard navigation, and route error, unavailable and not-found states. Verify each entry point can load directly and after refresh. Guest routes can report an unavailable artifact until publication ships. Protected workspace routes require the shared access guard.
- **API and shared infrastructure.** Start Fastify with oRPC and Zod. Publish one shared contract for the typed client and internal OpenAPI document. Use the typed workspace bootstrap to prove the browser-to-API path without connecting to Postgres. Wire request IDs, structured logging, typed errors, bounded outbound HTTP, and the shared request middleware for identity, permissions and tenant context. The Clerk boundary resolves provider identity to internal IDs for protected requests. Public health responses contain process status only.
- **Configuration and secrets.** Validate environment values before startup. Keep browser-visible configuration distinct from server secrets. Load and validate the runtime configuration needed by the scaffold through the shared configuration boundary. Record actionable configuration errors with sensitive values redacted. Keep local, CI and staging configuration and credentials isolated.
- **Data and platform services.** Initialize the Postgres access package and versioned migration workflow with the application database role and tenant context. Apply the repository's constraints and row-level security rules to tenant tables introduced by the scaffold. Provide the shared R2 object-storage and Upstash rate-limit boundaries with approved test substitutes where needed. Keep feature-specific data models, provider calls and job execution in their owning specs. Jobs run inside the main service when introduced. The existing converter remains a separate service.
- **Lifecycle and deployment.** Deploy both web surfaces to Cloudflare and the API to Render with isolated Neon staging. Use the process-only routine liveness probe and a separate on-demand check for database readiness. Keep the probe URL and cadence under the hosting decision. On shutdown, stop accepting traffic, drain active requests and close the database pool. Document which development resources and credentials are needed for the staging smoke test.
- **Delivery baseline.** Wire source checks and promotion checks in pull request CI. Run Phase 1 tests, mutation and coverage locally and attach the evidence to the pull request. Use the approved provider boundaries and production-compatible Postgres checks in their owning phases. Capture build, migration and smoke results against the exact deployed revision. [Phase 1 workflow](../phase-1-monorepo-and-quality-baseline/spec.md#branch-and-merge-policy)

### Testing Decisions

- **Clean checkout.** In Phase 1, follow the frozen install and start all three apps locally. Verify the builds and root checks. When persistence lands, start with a fresh local database and verify migrations. Run routine data checks with PGlite where compatible and the matching Postgres container when required by the verification rules.
- **Browser and API.** Use Playwright to load the public, guest and workspace entry points, refresh them directly and assert the expected shell or safe unavailable state. Exercise the typed workspace bootstrap through the real frontend and Fastify and assert its public-settings response shape. Once protected routes exist, confirm the workspace guard denies a protected request without an identity. Use deterministic identities at the approved third-party boundary for protected-path tests.
- **Persistence and isolation.** Run against Postgres. Apply the tenant migration and use the real request and persistence packages to verify that the owner context reads or changes its fixture and a different tenant is denied. Verify the row-level security policy independently under the application database role. Keep the fixture in the test environment. Check the storage and rate-limit interfaces against approved provider fakes in routine CI.
- **Startup, failure and shutdown.** Verify that invalid required settings block startup without exposing values. Take the database offline after startup and confirm that the explicit readiness check reports failure while routine liveness still responds without opening a database connection. Shut down during an in-flight request and verify it drains before the pool closes.
- **Staging smoke test.** Deploy the same revision of the web entry points and API, apply migrations to isolated Neon staging, load each web surface and verify the typed API path and service probes. Verify live R2 storage and confirm Upstash account access. Phase 6 verifies the rate-limit adapter. Record the deployed revision, environment, observed results and outstanding evidence. [Phase 5 decisions](decisions.md#34-phase-5-environments-ci-and-staging-skeleton)

### Out of Scope

- Phase 5 verifies Lectern's custom email-code and Google sign-in for approved testers through Clerk, workspace protection and server-side session checks on private API routes. Marketing, the guest unavailable state, public bootstrap and liveness remain public. Customer signup, tenant provisioning, account recovery and account settings belong to **Accounts, settings, and access**. Saved chat and Deck workflows belong to **Chat, artifacts, and deck library**.
- Checkout, credit settlement, AI generation, editing, exports, publication and comments are covered by the feature specs and exercised together in the full paid staging rehearsal.
- Detailed runtime admin tooling, full production rollout and feature-provider integration work follow their owning specifications.

### Further Notes

- Use the approved application boundaries and quality rules. [Architecture](../../docs/architecture.md) · [Workspace](../phase-1-monorepo-and-quality-baseline/decisions.md#d-019--monorepo-and-package-manager) · [Stack by layer](../../docs/tech-stack.md#a2-stack-by-layer) · [Repository rules](../../AGENTS.md#architecture-rules) · [Quality gates](../phase-1-monorepo-and-quality-baseline/decisions.md#d-032--quality-gates-guardrails-and-strictness)
- Use the existing contracts for configuration, requests and storage. [Runtime configuration](../phase-4-api-foundation-and-runtime-configuration/spec.md#rules) · [API contract](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary) · [Auth adapter](../phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) · [Persistence](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [Jobs and limits](../phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress) · [Hosting](decisions.md#d-021--main-process-hosting)
- Follow the established verification environments and launch rehearsal. [Test environments](../../docs/testing.md#test-environments-and-provider-boundaries) · [Public launch rehearsal](../../docs/testing.md#public-launch-rehearsal) · [V1 specification index](../../docs/roadmap.md)
- Apply `ready-for-agent` when publishing this spec as an issue.
