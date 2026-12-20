# 06: Apply owner and Guest access policy

Status: ready-for-agent

**What to build:** Decide what an Account owner or Guest can do using the action and trusted access context.

**Blocked by:** [05. Preserve Artifact identity across revisions](05-preserve-artifact-identity-across-revisions.md)

## Acceptance criteria

- [ ] Start with a failing public policy test. Verify paid owner editing, expired owner viewing and revocation, cross-tenant denial and denial when required context is missing.
- [ ] Verify Guest view, comment and download decisions for the corresponding Share grants. Reject expired and revoked grants.
- [ ] Assert typed internal denial reasons. Require the same public unavailable response for private and missing Artifacts when the policy is integrated with product routes.

[Phase 2 spec](../spec.md)

## Comments
