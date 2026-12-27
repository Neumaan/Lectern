# 0010 — Deliver public settings without waking Postgres

- **Context:** Public branding and available artifact types must change without a rebuild. Workspace bootstrap must survive a Fastify restart with Postgres stopped, and normal traffic should preserve the Neon compute budget.
- **Decision:** Keep authoritative publication history in Postgres and serve public settings from a durable, validated copy. Phase 4 proves this with local storage. Phase 5 verifies the hosted storage choice.
- **Consequences:** The public copy can briefly lag a committed publication. A failed copy update returns a pending result. An authorized retry or explicit repair completes public delivery without repeating the publication. Updates cannot move the public copy back to a lower version. Explicit fresh setup initializes the copy; missing or invalid settings on later startup produce an unavailable response. The public site's static HTML shows the build's settings until its runtime read applies the public copy ([D-038](../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-038--the-site-builds-with-its-settings-snapshot-and-applies-published-settings-after-load)).
- **Alternatives:** Querying Postgres on public reads would wake Neon and make bootstrap depend on it. An in-memory copy alone would be lost on restart.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [Phase 4 grilling decisions](../../.scratch/phase-4-api-foundation-and-runtime-configuration/decisions.md#33-phase-4-api-foundation-and-runtime-configuration) and [Neon compute budget](../../.scratch/phase-3-database-and-storage/decisions.md#neon-free-compute-budget).
