# Phase 14 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## D-035 — Share and view-analytics implementation

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 25, 27; D-005; D-006; D-023
- **Status:** accepted

### Decision

Snapshot the guest-visible published revision to R2 so the Cloudflare viewer can load it without a direct Postgres query. The artifact ID selects the artifact and its share grant. The page ID selects the opening content. View events for grants with analytics enabled go to the main app, are counted in Upstash and flush to Postgres on a schedule. Analytics are attributed to the artifact ID. Artifact types can define comment anchors and which sharing actions they support. [Share routes](../phase-8-public-website-and-onboarding/spec.md#guest-sharing) · [Publishing](../phase-13-exports-publishing-and-comments/spec.md#publishing)

### Consequences

The viewer stays within the platform CPU limit and survives restarts of the main app. A lost counter flush is acceptable; the authoritative count is reconciled from Postgres.
