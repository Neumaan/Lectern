# 02: Open the workspace with validated settings

Status: done

**What to build:** Open the built workspace and see the configured app name and available Artifact types with Postgres absent.

**Blocked by:** [01. Restore the quality baseline](01-restore-quality-baseline.md#01-restore-the-quality-baseline)

## Acceptance criteria

- [x] Start with a failing real-stack browser assertion for a known app name and catalog. Verify that each available Artifact type exposes its configured key and label, and the response contains only the approved fields.
- [x] Use one validated deployment settings source in Astro and Fastify. Start locally with the explicit local profile and IPv4 URLs. The configured workspace origin is permitted and another origin is rejected.
- [x] Verify that both workspace bootstrap and Fastify liveness work with Postgres absent. Invalid required configuration blocks startup with the setting name and a safe reason.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `tests/e2e/workspace-settings.e2e.ts`, `apps/api/src/index-cors.test.ts` and `apps/api/src/env.test.ts`.
