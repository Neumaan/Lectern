# Phase 6 specification

[Roadmap](../../docs/roadmap.md) · [Phase decisions](decisions.md)

## Phase work

1. Extend the Phase 5 Clerk integration through `@acme/auth` to customer email and Google sign-in, verification and recovery. Resolve provider identity to the internal user and tenant on the server.
2. Implement session expiry, profile and saved preferences. Enforce owner and guest access rules and stronger staff authentication on the server. Connect verified staff identity to config publication and rollback.
3. Apply rate limiting, secret handling, and the defensive upload, URL and moderation boundaries. Complete the access review notes needed for later feature routes.

## Spec 4. Accounts, settings, and access

**Depends on.** Specs 1, 15, 19, 20.

**Covers.** Specify email and Google sign-in through Clerk, verification and recovery, session expiry, stable internal identity, profile and saved preferences. Cover guest access, account ownership and stronger staff authentication. [Auth decision](decisions.md#d-024--authentication-adapter) · [Accounts page map](../phase-8-public-website-and-onboarding/spec.md#account-and-billing)

**Related sources.** [Access and checkout](../phase-8-public-website-and-onboarding/spec.md#access-and-checkout) · [Internal admin and support](../phase-8-public-website-and-onboarding/spec.md#internal-admin-and-support) · [Sign-in and privileged access · Q108](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Owner and guest model · Q71](../../docs/archive/research/early-grilling.md#21-saas-launch-checklist-questions) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) · [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics)

**Done when.** A customer can create an account, sign in with each supported method, recover access and persist preferences. An expired session cannot read private records, and staff permissions are enforced server-side.

**Open or to verify.** Define the remaining session, recovery and preference details in the account spec. Verify Clerk with approved development credentials.

## Spec 22. Application security and incident response

**Depends on.** Specs 1, 19, 20.

**Covers.** Specify tenant isolation, least privilege, credential handling, safe upload and URL boundaries, moderation of prompts and outputs, operational access review, abuse rate limits and incident response. Introduce reusable controls in `@acme/security` with their first real workflow. Spec 8 owns the source-ingestion workflow and its specialized URL handling. [Security](#security-rules) · [Repository rules](../../AGENTS.md#architecture-rules)

**Related sources.** [Internal admin and support](../phase-8-public-website-and-onboarding/spec.md#internal-admin-and-support) · [Defensive controls and audited access · Q115–Q117](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [API and database access checks · Q29](../../docs/archive/research/early-grilling.md#index-round-4-decisions) · [Customer-source handling · Q9](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [Authorization boundary](../phase-2-shared-packages/decisions.md#32-phase-2-shared-packages) · [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics) · [D-022](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [D-024](decisions.md#d-024--authentication-adapter) · [D-026](../phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress) · [D-032](../phase-1-monorepo-and-quality-baseline/decisions.md#d-032--quality-gates-guardrails-and-strictness) · [D-033](../phase-11-slide-format-and-ai-workflow/decisions.md#d-033--ai-and-media-adapters)

**Done when.** Account, guest and staff access checks enforce their boundaries. Representative malformed or disallowed uploads and URLs fail safely. Production roles and incident response steps are reviewable.

**Open or to verify.** Agree incident owners, escalation and response targets. Prove moderation and defensive AI regressions with launch fixtures.

## Security rules

The repository rules in `AGENTS.md` are the baseline for code. This document records the product-level decisions that affect security.

### Graded decisions

- Authentication and session handling go through an adapter selected by configuration; no custom token or password code.
- Share links enforce their configured role, password, expiry and download permissions.
- Configuration is validated with Zod on read. Invalid configuration blocks use.
- The converter endpoint and timeout are configuration. The converter key is a secret and is never written to source, documentation or logs.
- Product analytics and flags use hosted PostHog.
- Apply configurable upload size, source count, generation and spend limits. Validate file types before processing uploads. Moderate prompts and outputs and provide a report action on shared decks.
- Give support limited, audited access to job state and billing corrections. Keep private deck content outside routine support access.

### Customer content and external research

Keep private source material out of external search queries whenever a public-safe query can answer the research question. When private names, figures or text are necessary, show the exact proposed query and obtain the account owner's approval before sending it. Verify how the selected model, converter and search providers may retain and use content before processing real customer material. [Approved decision](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness)

### Shared artifact reports

Send guest reports to the staffed support inbox. Authorized staff can disable guest access to the reported artifact through an audited action. Only authorized staff can restore access after a staff action disables it.

### Exclusions

Third-party parser choices have not been graded.

Decisions: [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics), [D-009](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-009--everything-is-runtime-configuration), [D-013](../phase-0-scope-and-readiness/decisions.md#d-013--evidence-grades-and-assumptions-are-separated), [D-016](../phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract).
