# 06: Apply owner and Guest access policy

Status: done

**What to build:** Decide what an Account owner or Guest can do using the action and trusted access context.

**Blocked by:** [05. Preserve Artifact identity across revisions](05-preserve-artifact-identity-across-revisions.md#05-preserve-artifact-identity-across-revisions)

## Acceptance criteria

- [x] Start with a failing public policy test. Verify paid owner editing, expired owner viewing and revocation, cross-tenant denial and denial when required context is missing.
- [x] Verify Guest view, comment and download decisions for the corresponding Share grants. Reject expired and revoked grants.
- [x] Assert typed internal denial reasons. Require the same public unavailable response for private and missing Artifacts when the policy is integrated with product routes.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `packages/authz/tests/index.test.ts` and `packages/authz/tests/lib/policy.test.ts`.
