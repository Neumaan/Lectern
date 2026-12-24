# Phase 6 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## D-024 — Authentication adapter

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 25
- **Status:** accepted

### Decision

Clerk is the authentication provider in v1, behind a thin adapter in `@acme/auth`. Domain tables reference an internal `user.id` and never a Clerk id. The adapter is the only place that touches Clerk packages, and its interface is shaped so the provider can be swapped to Better Auth without changing business code.

Launch with email and Google sign-in. Require stronger authentication for privileged internal access.

### Consequences

Provider-specific webhooks, session tokens and OAuth configuration stay inside the adapter. A later migration to Better Auth is a replacement of that adapter plus a user-id mapping, not a rewrite of the application.
