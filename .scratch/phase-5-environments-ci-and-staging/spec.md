# Phase 5 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

Follow the [approved staging decisions](decisions.md#34-phase-5-environments-ci-and-staging-skeleton) for access, deployment, CI and rollback. The scaffold spans Phases 1–5. [Phase 5 gate](../../docs/roadmap.md#phase-5-environments-ci-and-staging-skeleton) · [Route ownership](../phase-8-public-website-and-onboarding/spec.md#signed-in-workspace) · [Smoke checks](../../docs/testing.md#test-environments-and-provider-boundaries)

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

V1 specification 1 · Draft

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
